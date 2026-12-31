import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeApprovedSeller } from '@/lib/supabase/auth-seller';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { canSellerMarkDelivered, computeRatingSummary } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

const sellerOrderActionSchema = z.object({
  orderId: z.string().uuid('ID pesanan tidak valid.'),
  action: z.enum(['mark_delivered', 'complete_manual_queue']),
  sellerNote: z.string().trim().max(300).optional().default(''),
});

export async function GET(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: orders, error }, { data: allSellerReviews }] = await Promise.all([
    supabase
      .from('orders')
      .select(
        'id, order_code, product_name_snapshot, fulfillment_type_snapshot, qty, unit_price_idr, total_idr, buyer_contact, roblox_username, payment_mode, status, created_at, delivered_at, auto_complete_at, confirmed_by_buyer_at, completed_at'
      )
      .eq('seller_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('product_reviews')
      .select('order_id, rating, comment, buyer_display_name, created_at')
      .eq('seller_id', auth.userId),
  ]);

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

  const reviewByOrder = new Map<
    string,
    { rating: number; comment: string; buyerDisplayName: string; createdAt: string }
  >();
  const allRatings: number[] = [];
  for (const rv of allSellerReviews || []) {
    const ratingNum = Number(rv.rating);
    allRatings.push(ratingNum);
    reviewByOrder.set(String(rv.order_id), {
      rating: ratingNum,
      comment: String(rv.comment || ''),
      buyerDisplayName: String(rv.buyer_display_name || 'Pembeli'),
      createdAt: String(rv.created_at),
    });
  }

  return NextResponse.json({
    shopRating: computeRatingSummary(allRatings),
    orders: orderRows.map((o) => ({
      ...o,
      unreadChatCount: unreadChatByOrder.get(String(o.id)) || 0,
      review: reviewByOrder.get(String(o.id)) || null,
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

  if (!canSellerMarkDelivered(order.status, order.fulfillment_type_snapshot)) {
    return NextResponse.json(
      { error: 'Hanya pesanan manual lunas yang menunggu pengiriman yang bisa ditandai dikirim.' },
      { status: 409 }
    );
  }

  const now = new Date();
  const autoComplete = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const noteText =
    sellerNote || `Pesanan dikirim oleh penjual (${auth.seller.shop_name}). Menunggu konfirmasi pembeli.`;

  const { data: updated, error: updErr } = await supabase
    .from('orders')
    .update({
      status: 'delivered',
      admin_note: noteText,
      delivered_at: now.toISOString(),
      auto_complete_at: autoComplete.toISOString(),
    })
    .eq('id', order.id)
    .eq('seller_id', auth.userId)
    .in('status', ['paid_pending_admin', 'paid_needs_review'])
    .select('id')
    .maybeSingle();

  if (updErr) {
    return NextResponse.json({ error: 'Gagal memperbarui status pengiriman.' }, { status: 500 });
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
        title: `Pesanan ${order.order_code} sudah dikirim`,
        body: `Cek ${order.product_name_snapshot} di game Roblox, lalu tekan "Pesanan Diterima" dan beri rating di tab Transaksi.`,
      });
    } catch {
      // Non-blocking notification failure
    }
  }

  return NextResponse.json({
    ok: true,
    status: 'delivered',
    deliveredAt: now.toISOString(),
    autoCompleteAt: autoComplete.toISOString(),
  });
}
