import { NextResponse } from 'next/server';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import { getPaymentAdapter } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/**
 * Endpoint Webhook Payment Gateway Generik:
 *   POST /api/webhooks/{provider}   (contoh: /api/webhooks/mock)
 *
 * Prinsip keamanan:
 * 1. Baca RAW body sebelum JSON.parse() agar verifikasi HMAC/signature akurat.
 * 2. Tolak request jika signature/token tidak valid (401).
 * 3. Cocokkan nominal & order_code di dalam RPC PostgreSQL atomik.
 * 4. Idempotent via UNIQUE (provider, event_key) di tabel `webhook_events`.
 * 5. Respons cepat tanpa tugas berat/lambat (hindari timeout serverless).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ error: 'Server belum dikonfigurasi.' }, { status: 503 });
  }

  const { provider } = await context.params;
  const adapter = getPaymentAdapter(provider);
  if (!adapter) {
    return NextResponse.json({ error: 'Provider webhook tidak dikenali.' }, { status: 404 });
  }

  const rawBody = await request.text();
  const event = await adapter.verifyAndParseWebhook(rawBody, request.headers);

  if (!event.validSignature) {
    return NextResponse.json(
      { error: event.reason || 'Signature webhook tidak valid.' },
      { status: 401 }
    );
  }

  if (!event.eventKey || !event.orderCode) {
    return NextResponse.json(
      { error: event.reason || 'event_key atau order_code tidak lengkap.' },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();

  try {
    if (event.status === 'paid') {
      const { data, error } = await supabase.rpc('confirm_order_payment_atomic', {
        p_order_code: event.orderCode,
        p_provider: event.provider,
        p_event_key: event.eventKey,
        p_amount_idr: event.amountIdr,
        p_provider_ref: event.providerRef,
        p_payload_summary: event.payloadSummary,
      });

      if (error) {
        return NextResponse.json({ error: 'Gagal memproses transaksi.' }, { status: 500 });
      }

      const result = data as { outcome?: string; status?: string; order_id?: string; needs_review?: boolean } | null;
      if (result?.outcome === 'amount_mismatch') {
        // Tetap balas 200 agar provider tidak retry spam terus-menerus, namun tercatat error di fulfillment_logs
        return NextResponse.json({ ok: false, outcome: 'amount_mismatch' }, { status: 200 });
      }

      if (result?.outcome === 'processed' && result?.order_id) {
        try {
          const { data: ord } = await supabase
            .from('orders')
            .select('buyer_user_id, seller_id, order_code, product_name_snapshot')
            .eq('id', result.order_id)
            .maybeSingle();

          if (ord?.buyer_user_id) {
            const title =
              result.status === 'paid_fulfilled'
                ? `Pembayaran ${ord.order_code} lunas — kode terbuka`
                : result.status === 'paid_pending_admin'
                  ? `Pembayaran ${ord.order_code} lunas — menunggu pengiriman penjual`
                  : `Pembayaran ${ord.order_code} diterima — perlu review admin`;
            await supabase.from('buyer_notifications').insert({
              user_id: ord.buyer_user_id,
              order_id: result.order_id,
              title,
              body: `Cek detail pesanan ${ord.product_name_snapshot} di tab Transaksi.`,
            });
          }

          if (ord?.seller_id && ord.seller_id !== ord.buyer_user_id) {
            const sellerTitle =
              result.status === 'paid_fulfilled'
                ? `Pesanan baru ${ord.order_code} lunas (terkirim otomatis)`
                : `Pesanan baru ${ord.order_code} lunas — segera kirim!`;
            const sellerBody =
              result.status === 'paid_fulfilled'
                ? `${ord.product_name_snapshot} telah lunas dan kode dikirim otomatis ke pembeli.`
                : `Pembeli sudah membayar ${ord.product_name_snapshot}. Buka Dashboard Penjual (/penjual) untuk memproses & chat pembeli.`;
            await supabase.from('buyer_notifications').insert({
              user_id: ord.seller_id,
              order_id: result.order_id,
              title: sellerTitle,
              body: sellerBody,
            });
          }
        } catch {
          // Non-blocking notification failure must not affect webhook acknowledgement
        }
      }

      return NextResponse.json({ ok: true, result }, { status: 200 });
    }

    if (event.status === 'expired' || event.status === 'failed') {
      const { data: orderRow } = await supabase
        .from('orders')
        .select('id, status, buyer_user_id, order_code')
        .eq('order_code', event.orderCode)
        .maybeSingle();

      if (orderRow && orderRow.status === 'pending_payment') {
        await supabase.rpc('cancel_order_atomic', {
          p_order_id: orderRow.id,
          p_new_status: 'expired',
          p_reason: `Status webhook provider: ${event.status}`,
        });
        if (orderRow.buyer_user_id) {
          try {
            await supabase.from('buyer_notifications').insert({
              user_id: orderRow.buyer_user_id,
              order_id: orderRow.id,
              title: `Pesanan ${orderRow.order_code} kedaluwarsa`,
              body: 'Batas waktu pembayaran berakhir dan reservasi stok dilepas.',
            });
          } catch {
            // Non-blocking
          }
        }
      }
      return NextResponse.json({ ok: true, outcome: 'marked_expired' }, { status: 200 });
    }

    return NextResponse.json({ ok: true, outcome: 'ignored_pending_status' }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Kesalahan internal webhook.' }, { status: 500 });
  }
}
