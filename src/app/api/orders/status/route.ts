import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import { normalizeContact, sanitizeWaNumber } from '@/lib/format';

export const dynamic = 'force-dynamic';

const statusLookupSchema = z.object({
  orderCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^RPN-[A-Z0-9]{6,12}$/, 'Format Kode Pesanan harus RPN-XXXXXXXX.')),
  buyerContact: z.string().trim().min(5, 'Masukkan WhatsApp atau email saat checkout.').max(120),
});

/**
 * Lookup status pesanan aman untuk pembeli.
 *
 * - Tidak pernah membuka `digital_items.secret_payload` berdasarkan redirect URL (?status=success).
 * - Kode digital HANYA dikembalikan jika:
 *   1) orderCode + buyerContact cocok, DAN
 *   2) status order di database sudah 'paid_fulfilled' atau 'completed'.
 */
export async function POST(request: Request) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { error: 'Backend Supabase belum dikonfigurasi.' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = statusLookupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input pencarian tidak valid.' },
      { status: 400 }
    );
  }

  const { orderCode, buyerContact } = parsed.data;
  const normalized = normalizeContact(buyerContact);
  const supabase = getSupabaseAdminClient();

  try {
    const { data: order, error: ordErr } = await supabase
      .from('orders')
      .select(
        'id, order_code, product_name_snapshot, fulfillment_type_snapshot, qty, unit_price_idr, unique_code, total_idr, roblox_username, payment_mode, payment_provider, status, expires_at, created_at, paid_at, fulfilled_at, completed_at'
      )
      .eq('order_code', orderCode)
      .eq('buyer_contact_normalized', normalized)
      .maybeSingle();

    if (ordErr) {
      return NextResponse.json({ error: 'Gagal memeriksa pesanan.' }, { status: 500 });
    }
    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan atau kontak tidak cocok.' },
        { status: 404 }
      );
    }

    const [{ data: payment }, { data: settings }] = await Promise.all([
      supabase
        .from('payments')
        .select('provider, provider_ref, payment_url, qr_string, status, expires_at')
        .eq('order_id', order.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('store_settings')
        .select('wa_number, qris_url')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    let digitalSecrets: string[] = [];
    if (
      order.fulfillment_type_snapshot === 'auto_stock' &&
      (order.status === 'paid_fulfilled' || order.status === 'completed')
    ) {
      const { data: items } = await supabase
        .from('digital_items')
        .select('secret_payload')
        .eq('reserved_order_id', order.id)
        .eq('status', 'sold')
        .order('sold_at', { ascending: true });

      digitalSecrets = Array.isArray(items)
        ? items.map((i) => String(i.secret_payload || '')).filter(Boolean)
        : [];
    }

    const waNumber = sanitizeWaNumber(
      settings?.wa_number || process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890'
    );
    const waText = `Halo Admin RAPUNEO, saya ingin cek pesanan #${order.order_code} (${order.product_name_snapshot}).`;

    return NextResponse.json({
      order: {
        orderCode: order.order_code,
        productName: order.product_name_snapshot,
        fulfillmentType: order.fulfillment_type_snapshot,
        qty: order.qty,
        unitPriceIdr: order.unit_price_idr,
        uniqueCode: order.unique_code,
        totalIdr: order.total_idr,
        robloxUsername: order.roblox_username,
        paymentMode: order.payment_mode,
        paymentProvider: order.payment_provider,
        status: order.status,
        expiresAt: order.expires_at,
        createdAt: order.created_at,
        paidAt: order.paid_at,
        fulfilledAt: order.fulfilled_at,
        completedAt: order.completed_at,
      },
      payment: payment
        ? {
            provider: payment.provider,
            providerRef: payment.provider_ref,
            paymentUrl: payment.payment_url,
            qrString: payment.qr_string,
            status: payment.status,
            qrisFallbackUrl: settings?.qris_url || '/qris.png',
          }
        : null,
      digitalSecrets,
      waHelpUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`,
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan server.' }, { status: 500 });
  }
}
