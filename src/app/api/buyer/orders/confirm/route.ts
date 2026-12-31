import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { canBuyerConfirmOrder } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

const confirmSchema = z.object({
  orderId: z.string().uuid('ID pesanan tidak valid.'),
});

export async function POST(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'ID pesanan tidak valid.' }, { status: 400 });
  }

  const { orderId } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: order, error: ordErr } = await supabase
    .from('orders')
    .select('id, order_code, buyer_user_id, seller_id, product_name_snapshot, status')
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !order || order.buyer_user_id !== buyer.userId) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  if (!canBuyerConfirmOrder(order.status)) {
    return NextResponse.json(
      { error: 'Hanya pesanan berstatus sudah dikirim yang bisa dikonfirmasi diterima.' },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error: updErr } = await supabase
    .from('orders')
    .update({
      status: 'completed',
      completed_at: nowIso,
      confirmed_by_buyer_at: nowIso,
    })
    .eq('id', order.id)
    .eq('buyer_user_id', buyer.userId)
    .eq('status', 'delivered')
    .select('id')
    .maybeSingle();

  if (updErr) {
    return NextResponse.json({ error: 'Gagal mengonfirmasi penerimaan pesanan.' }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'Status pesanan sudah berubah. Silakan muat ulang halaman.' },
      { status: 409 }
    );
  }

  if (order.seller_id && order.seller_id !== buyer.userId) {
    try {
      await supabase.from('buyer_notifications').insert({
        user_id: order.seller_id,
        order_id: order.id,
        title: `Pesanan ${order.order_code} dikonfirmasi diterima`,
        body: `Pembeli telah mengonfirmasi penerimaan ${order.product_name_snapshot}.`,
      });
    } catch {
      // Non-blocking notification failure
    }
  }

  return NextResponse.json({ ok: true, status: 'completed', confirmedAt: nowIso });
}
