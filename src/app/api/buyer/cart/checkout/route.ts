import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { normalizeContact, sanitizeWaNumber } from '@/lib/format';
import { generateOrderCode, generateUniqueCode } from '@/lib/order-codes';
import {
  getActivePaymentMode,
  getConfiguredProviderName,
  getPaymentAdapter,
} from '@/lib/payments';

export const dynamic = 'force-dynamic';

const cartCheckoutSchema = z.object({
  buyerContact: z.string().trim().min(5, 'Isi WhatsApp atau email yang valid.').max(120),
  robloxUsername: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[A-Za-z0-9_]{3,20}$/.test(v), {
      message: 'Username Roblox harus 3-20 karakter huruf, angka, atau _.',
    })
    .optional()
    .default(''),
  preferredMode: z.enum(['auto_gateway', 'manual_qris']).optional(),
});

export async function POST(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json(
      { error: 'Silakan masuk atau daftar akun pembeli terlebih dahulu untuk checkout keranjang.' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = cartCheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data checkout tidak valid.' },
      { status: 400 }
    );
  }

  const { buyerContact, robloxUsername, preferredMode } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const [{ data: cartRows, error: cartErr }, { data: settings }] = await Promise.all([
    supabase
      .from('buyer_cart_items')
      .select('product_id, qty, roblox_username')
      .eq('user_id', buyer.userId),
    supabase
      .from('store_settings')
      .select('store_open, payment_mode, wa_number, qris_url')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  if (cartErr || !cartRows || cartRows.length === 0) {
    return NextResponse.json({ error: 'Keranjang belanja masih kosong.' }, { status: 400 });
  }

  const envMode = getActivePaymentMode();
  const dbMode = (settings?.payment_mode as 'auto_gateway' | 'manual_qris' | undefined) || envMode;
  const effectiveMode: 'auto_gateway' | 'manual_qris' =
    envMode === 'manual_qris' || dbMode === 'manual_qris' || preferredMode === 'manual_qris'
      ? 'manual_qris'
      : 'auto_gateway';

  const configuredProvider = getConfiguredProviderName();
  const activeAdapter =
    effectiveMode === 'auto_gateway' ? getPaymentAdapter(configuredProvider) : null;
  const useManualFallback =
    effectiveMode === 'manual_qris' || !activeAdapter || !activeAdapter.isConfigured();

  const finalMode: 'auto_gateway' | 'manual_qris' = useManualFallback
    ? 'manual_qris'
    : 'auto_gateway';
  const finalProvider = useManualFallback ? 'manual' : activeAdapter!.name;
  const buyerContactNormalized = normalizeContact(buyerContact);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '');
  const waNumber = sanitizeWaNumber(
    settings?.wa_number || process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890'
  );

  const productIds = Array.from(new Set(cartRows.map((r) => String(r.product_id))));
  const { data: prodMetaRows } = await supabase
    .from('products')
    .select('id, name, seller_id')
    .in('id', productIds);

  const productMetaMap = new Map<string, { name: string; sellerId: string | null }>();
  const sellerIds = new Set<string>();
  for (const p of prodMetaRows || []) {
    const sId = p.seller_id ? String(p.seller_id) : null;
    productMetaMap.set(String(p.id), { name: String(p.name || 'Produk'), sellerId: sId });
    if (sId) sellerIds.add(sId);
  }

  const sellerStatusMap = new Map<string, string>();
  if (sellerIds.size > 0) {
    const { data: sellerRows } = await supabase
      .from('seller_profiles')
      .select('user_id, status')
      .in('user_id', Array.from(sellerIds));
    for (const s of sellerRows || []) {
      sellerStatusMap.set(String(s.user_id), String(s.status));
    }
  }

  const createdOrders: Array<{
    orderCode: string;
    productName: string;
    totalIdr: number;
    status: string;
    paymentUrl: string | null;
    waConfirmUrl: string;
  }> = [];
  const errors: string[] = [];

  for (const row of cartRows) {
    const prodMeta = productMetaMap.get(String(row.product_id));
    const productSellerId = prodMeta?.sellerId || null;

    if (productSellerId && productSellerId === buyer.userId) {
      errors.push(`Kamu tidak bisa membeli produk milik tokomu sendiri (${prodMeta?.name || 'produk'}).`);
      continue;
    }

    if (productSellerId && sellerStatusMap.get(productSellerId) !== 'approved') {
      errors.push(`Toko untuk produk ${prodMeta?.name || 'ini'} sedang tidak aktif.`);
      continue;
    }

    const orderCode = generateOrderCode();
    const uniqueCode = generateUniqueCode(useManualFallback);
    const chosenRoblox = row.roblox_username || robloxUsername || null;

    const { data: rpcResult, error: rpcErr } = await supabase.rpc('create_order_atomic', {
      p_order_code: orderCode,
      p_product_id: row.product_id,
      p_qty: row.qty,
      p_buyer_contact: buyerContact,
      p_buyer_contact_normalized: buyerContactNormalized,
      p_roblox_username: chosenRoblox,
      p_payment_mode: finalMode,
      p_payment_provider: finalProvider,
      p_unique_code: uniqueCode,
      p_ttl_minutes: 30,
    });

    if (rpcErr || !rpcResult) {
      const msg = rpcErr?.message || '';
      if (msg.includes('ROBLOX_USERNAME_REQUIRED')) {
        errors.push('Ada produk yang wajib mengisi Username Roblox (3-20 karakter).');
      } else if (msg.includes('INSUFFICIENT_STOCK')) {
        errors.push('Stok salah satu produk di keranjang tidak mencukupi.');
      } else if (msg.includes('STORE_CLOSED')) {
        errors.push('Toko sedang tutup sementara.');
      } else {
        errors.push('Gagal memproses salah satu item keranjang.');
      }
      continue;
    }

    const order = rpcResult as {
      order_id: string;
      order_code: string;
      product_name: string;
      qty: number;
      total_idr: number;
      status: string;
      expires_at: string;
    };

    // Link order to authenticated buyer & seller, then remove item from cart
    await Promise.all([
      supabase
        .from('orders')
        .update({
          buyer_user_id: buyer.userId,
          seller_id: productSellerId,
        })
        .eq('id', order.order_id),
      supabase
        .from('buyer_cart_items')
        .delete()
        .eq('user_id', buyer.userId)
        .eq('product_id', row.product_id),
    ]);

    let paymentUrl: string | null = null;
    let qrString: string | null = null;
    let providerRef: string | null = null;
    let rawResponseSanitized: Record<string, unknown> = {};

    if (!useManualFallback && activeAdapter) {
      try {
        const tx = await activeAdapter.createTransaction({
          orderCode: order.order_code,
          productName: order.product_name,
          qty: order.qty,
          amountIdr: order.total_idr,
          buyerContact,
          returnUrl: `${appUrl}/cek-pesanan?order=${encodeURIComponent(order.order_code)}`,
          webhookUrl: `${appUrl}/api/webhooks/${activeAdapter.name}`,
          expiresAtIso: order.expires_at,
        });
        providerRef = tx.providerRef;
        paymentUrl = tx.paymentUrl;
        qrString = tx.qrString;
        rawResponseSanitized = tx.rawResponseSanitized;
      } catch {
        rawResponseSanitized = { fallbackUsed: true };
      }
    } else {
      rawResponseSanitized = { manualFallback: true, uniqueCode };
    }

    await Promise.all([
      supabase.from('payments').insert({
        order_id: order.order_id,
        provider: finalProvider,
        provider_ref: providerRef,
        payment_url: paymentUrl,
        qr_string: qrString,
        amount_idr: order.total_idr,
        status: 'pending',
        raw_response_sanitized: rawResponseSanitized,
        expires_at: order.expires_at,
      }),
      supabase.from('buyer_notifications').insert({
        user_id: buyer.userId,
        order_id: order.order_id,
        title: `Pesanan ${order.order_code} dibuat`,
        body: `Selesaikan pembayaran Rp${order.total_idr.toLocaleString('id-ID')} untuk ${order.product_name}.`,
      }),
    ]);

    const waText = [
      'Halo Admin RAPUNEO, saya ingin konfirmasi pesanan:',
      `• Order ID: #${order.order_code}`,
      `• Produk: ${order.product_name} (${order.qty}x)`,
      `• Total Bayar: Rp${order.total_idr.toLocaleString('id-ID')}`,
      chosenRoblox ? `• Username Roblox: ${chosenRoblox}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    createdOrders.push({
      orderCode: order.order_code,
      productName: order.product_name,
      totalIdr: order.total_idr,
      status: order.status,
      paymentUrl,
      waConfirmUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`,
    });
  }

  if (createdOrders.length === 0) {
    return NextResponse.json(
      { error: errors[0] || 'Tidak ada pesanan yang berhasil dibuat.', errors },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    orders: createdOrders,
    warnings: errors,
  });
}
