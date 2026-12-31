import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getOptionalBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import {
  normalizeContact,
  sanitizeWaNumber,
} from '@/lib/format';
import { generateOrderCode, generateUniqueCode } from '@/lib/order-codes';
import {
  getActivePaymentMode,
  getConfiguredProviderName,
  getPaymentAdapter,
} from '@/lib/payments';

export const dynamic = 'force-dynamic';

const checkoutSchema = z.object({
  productId: z.string().uuid('ID produk tidak valid.'),
  qty: z.number().int().min(1).max(100),
  buyerContact: z.string().trim().min(5, 'Isi WhatsApp atau email yang valid.').max(120),
  robloxUsername: z.string().trim().max(20).optional().default(''),
  preferredMode: z.enum(['auto_gateway', 'manual_qris']).optional(),
});

export async function POST(request: Request) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: 'Backend Supabase belum dikonfigurasi di environment ini.' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data checkout tidak valid.' },
      { status: 400 }
    );
  }

  const { productId, qty, buyerContact, robloxUsername, preferredMode } = parsed.data;
  const supabase = getSupabaseAdminClient();
  const buyer = await getOptionalBuyer(request);

  try {
    const [{ data: settings }, { data: targetProduct }] = await Promise.all([
      supabase
        .from('store_settings')
        .select('store_open, payment_mode, wa_number, qris_url')
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('products')
        .select('id, seller_id')
        .eq('id', productId)
        .maybeSingle(),
    ]);

    const productSellerId = targetProduct?.seller_id ? String(targetProduct.seller_id) : null;
    if (productSellerId && buyer && productSellerId === buyer.userId) {
      return NextResponse.json(
        { error: 'Kamu tidak bisa membeli produk dari tokomu sendiri.' },
        { status: 400 }
      );
    }

    if (productSellerId) {
      const { data: sellerRow } = await supabase
        .from('seller_profiles')
        .select('status')
        .eq('user_id', productSellerId)
        .maybeSingle();
      if (!sellerRow || sellerRow.status !== 'approved') {
        return NextResponse.json(
          { error: 'Toko penjual produk ini sedang tidak aktif.' },
          { status: 400 }
        );
      }
    }

    const envMode = getActivePaymentMode();
    const dbMode = (settings?.payment_mode as 'auto_gateway' | 'manual_qris' | undefined) || envMode;
    // Flag switch: jika salah satu (env atau admin DB) memilih manual_qris, paksa manual fallback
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
    const uniqueCode = generateUniqueCode(useManualFallback);
    const orderCode = generateOrderCode();
    const buyerContactNormalized = normalizeContact(buyerContact);

    // Atomic order creation + price verification + stock lock inside PostgreSQL RPC
    const { data: rpcResult, error: rpcErr } = await supabase.rpc('create_order_atomic', {
      p_order_code: orderCode,
      p_product_id: productId,
      p_qty: qty,
      p_buyer_contact: buyerContact,
      p_buyer_contact_normalized: buyerContactNormalized,
      p_roblox_username: robloxUsername || null,
      p_payment_mode: finalMode,
      p_payment_provider: finalProvider,
      p_unique_code: uniqueCode,
      p_ttl_minutes: 30,
    });

    if (rpcErr || !rpcResult) {
      const msg = rpcErr?.message || '';
      if (msg.includes('STORE_CLOSED')) {
        return NextResponse.json({ error: 'Toko sedang tutup sementara.' }, { status: 409 });
      }
      if (msg.includes('INSUFFICIENT_STOCK')) {
        return NextResponse.json({ error: 'Stok produk tidak mencukupi.' }, { status: 409 });
      }
      if (msg.includes('ROBLOX_USERNAME_REQUIRED')) {
        return NextResponse.json(
          { error: 'Produk ini wajib mengisi Username Roblox (3-20 karakter huruf/angka/_).' },
          { status: 400 }
        );
      }
      if (msg.includes('PRODUCT_NOT_FOUND')) {
        return NextResponse.json({ error: 'Produk tidak ditemukan atau nonaktif.' }, { status: 404 });
      }
      return NextResponse.json({ error: 'Gagal membuat pesanan.' }, { status: 500 });
    }

    const order = rpcResult as {
      order_id: string;
      order_code: string;
      product_name: string;
      fulfillment_type: 'auto_stock' | 'manual_queue';
      qty: number;
      unit_price_idr: number;
      unique_code: number;
      total_idr: number;
      status: string;
      expires_at: string;
    };

    const orderPatch: Record<string, unknown> = {};
    if (buyer) orderPatch.buyer_user_id = buyer.userId;
    if (productSellerId) orderPatch.seller_id = productSellerId;

    if (Object.keys(orderPatch).length > 0 || buyer) {
      try {
        const tasks: PromiseLike<unknown>[] = [];
        if (Object.keys(orderPatch).length > 0) {
          tasks.push(supabase.from('orders').update(orderPatch).eq('id', order.order_id));
        }
        if (buyer) {
          tasks.push(
            supabase.from('buyer_notifications').insert({
              user_id: buyer.userId,
              order_id: order.order_id,
              title: `Pesanan ${order.order_code} dibuat`,
              body: `Selesaikan pembayaran Rp${order.total_idr.toLocaleString('id-ID')} untuk ${order.product_name}.`,
            })
          );
        }
        await Promise.all(tasks);
      } catch {
        // Non-blocking
      }
    }

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '');
    const waNumber = sanitizeWaNumber(
      settings?.wa_number || process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890'
    );
    const qrisUrl = settings?.qris_url || '/qris.png';

    let paymentUrl: string | null = null;
    let qrString: string | null = null;
    let providerRef: string | null = null;
    let instructions = '';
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
        instructions = tx.instructions;
        rawResponseSanitized = tx.rawResponseSanitized;
      } catch (err) {
        // Log error provider & turunkan status ke instruksi manual agar uang & order tetap tercatat
        await supabase.from('fulfillment_logs').insert({
          order_id: order.order_id,
          order_code: order.order_code,
          event_type: 'GATEWAY_CREATE_FAILED_FALLBACK',
          severity: 'warning',
          message: err instanceof Error ? err.message : 'Gagal memanggil API provider pembayaran.',
          metadata: { provider: activeAdapter.name },
        });
        instructions =
          'Payment gateway otomatis sedang tidak aktif/dalam konfigurasi. Silakan selesaikan pembayaran manual via QRIS di bawah lalu konfirmasi ke Admin WhatsApp.';
        rawResponseSanitized = { fallbackUsed: true };
      }
    } else {
      instructions =
        'Mode pembayaran manual (QRIS/E-Wallet/Transfer): bayar PERSIS sesuai total nominal (sudah termasuk kode unik), lalu kirim bukti pembayaran ke WhatsApp Admin. Setelah diverifikasi admin, produk akan langsung diproses.';
      rawResponseSanitized = { manualFallback: true, uniqueCode: order.unique_code };
    }

    await supabase.from('payments').insert({
      order_id: order.order_id,
      provider: finalProvider,
      provider_ref: providerRef,
      payment_url: paymentUrl,
      qr_string: qrString,
      amount_idr: order.total_idr,
      status: 'pending',
      raw_response_sanitized: rawResponseSanitized,
      expires_at: order.expires_at,
    });

    const waText = [
      `Halo Admin RAPUNEO, saya ingin konfirmasi pesanan:`,
      `• Order ID: #${order.order_code}`,
      `• Produk: ${order.product_name} (${order.qty}x)`,
      `• Total Bayar: Rp${order.total_idr.toLocaleString('id-ID')}`,
      robloxUsername ? `• Username Roblox: ${robloxUsername}` : null,
      `• Kontak: ${buyerContact}`,
    ]
      .filter(Boolean)
      .join('\n');

    return NextResponse.json({
      order: {
        orderCode: order.order_code,
        productName: order.product_name,
        fulfillmentType: order.fulfillment_type,
        qty: order.qty,
        unitPriceIdr: order.unit_price_idr,
        uniqueCode: order.unique_code,
        totalIdr: order.total_idr,
        status: order.status,
        expiresAt: order.expires_at,
      },
      payment: {
        mode: finalMode,
        provider: finalProvider,
        providerRef,
        paymentUrl,
        qrString,
        qrisFallbackUrl: qrisUrl,
        instructions,
        waConfirmUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan server saat checkout.' }, { status: 500 });
  }
}
