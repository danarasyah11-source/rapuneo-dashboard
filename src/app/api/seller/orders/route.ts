import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeApprovedSeller } from '@/lib/supabase/auth-seller';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const sellerOrderActionSchema = z.object({
  orderId: z.string().uuid('ID pesanan tidak valid.'),
  action: z.enum(['complete_manual_queue']),
  sellerNote: z.string().trim().max(300).optional().default(''),
});

export async function GET(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseAdminClient();
  const { data: orders, error } = await supabase
    .from('orders')
    .select(
      'id, order_code, product_name_snapshot, fulfillment_type_snapshot, qty, unit_price_idr, total_idr, buyer_contact, roblox_username, payment_mode, status, created_at, completed_at'
    )
    .eq('seller_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pesanan masuk.' }, { status: 500 });
  }

  const orderRows = orders || [];
  const orderIds = orderRows.map((o) => String(o.id));
  const unreadChatByOrder = new Map<string, number>();

  if (orderIds.length > 0) {
    const { data: unreadRows } = await supabase
      .from('order_messages')
      .select('order_id')
      .in('order_id', orderIds)
      .neq('sender_role', 'seller')
      .eq('is_read_by_seller', false);

    for (const r of unreadRows || []) {
      const key = String(r.order_id || '');
      if (!key) continue;
      unreadChatByOrder.set(key, (unreadChatByOrder.get(key) || 0) + 1);
    }
  }

  return NextResponse.json({
    orders: orderRows.map((o) => ({
      ...o,
      unreadChatCount: unreadChatByOrder.get(String(o.id)) || 0,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = sellerOrderActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Aksi pesanan tidak valid.' }, { status: 400 });
  }

  const { orderId, sellerNote } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: order, error: ordErr } = await supabase
    .from('orders')
    .select('id, order_code, seller_id, buyer_user_id, product_name_snapshot, status, fulfillment_type_snapshot')
    .eq('id', orderId)
    .maybeSingle();

  if (ordErr || !order || order.seller_id !== auth.userId) {
    return NextResponse.json(
      { error: 'Pesanan tidak ditemukan atau bukan milik tokomu.' },
      { status: 404 }
    );
  }

  if (!['paid_pending_admin', 'paid_needs_review'].includes(order.status)) {
    return NextResponse.json(
      { error: 'Hanya pesanan lunas yang menunggu pengiriman yang bisa diselesaikan.' },
      { status: 409 }
    );
  }

  const noteText = sellerNote || `Pesanan dikirim oleh penjual (${auth.seller.shop_name}).`;
  const { data: updated, error: updErr } = await supabase
    .from('orders')
    .update({
      status: 'completed',
      admin_note: noteText,
      completed_at: new Date().toISOString(),
    })
    .eq('id', order.id)
    .eq('seller_id', auth.userId)
    .in('status', ['paid_pending_admin', 'paid_needs_review'])
    .select('id')
    .maybeSingle();

  if (updErr) {
    return NextResponse.json({ error: 'Gagal menyelesaikan pesanan.' }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'Status pesanan sudah berubah, silakan refresh halaman.' },
      { status: 409 }
    );
  }

  if (order.buyer_user_id) {
    try {
      await supabase.from('buyer_notifications').insert({
        user_id: order.buyer_user_id,
        order_id: order.id,
        title: `Pesanan ${order.order_code} selesai`,
        body: `${order.product_name_snapshot} sudah diselesaikan oleh ${auth.seller.shop_name}.`,
      });
    } catch {
      // Non-blocking notification failure
    }
  }

  return NextResponse.json({ ok: true, status: 'completed' });
}
