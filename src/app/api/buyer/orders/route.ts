import { NextResponse } from 'next/server';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data: orders, error } = await supabase
    .from('orders')
    .select(
      'id, order_code, product_name_snapshot, fulfillment_type_snapshot, qty, unit_price_idr, unique_code, total_idr, roblox_username, payment_mode, payment_provider, status, expires_at, created_at, paid_at, fulfilled_at, delivered_at, auto_complete_at, confirmed_by_buyer_at, completed_at'
    )
    .eq('buyer_user_id', buyer.userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat riwayat pesanan.' }, { status: 500 });
  }

  const fulfilledIds = (orders || [])
    .filter(
      (o) =>
        o.fulfillment_type_snapshot === 'auto_stock' &&
        (o.status === 'paid_fulfilled' || o.status === 'completed')
    )
    .map((o) => o.id);

  const secretsByOrder = new Map<string, string[]>();
  if (fulfilledIds.length > 0) {
    const { data: items } = await supabase
      .from('digital_items')
      .select('reserved_order_id, secret_payload')
      .in('reserved_order_id', fulfilledIds)
      .eq('status', 'sold')
      .order('sold_at', { ascending: true });

    for (const item of items || []) {
      const key = String(item.reserved_order_id || '');
      if (!key) continue;
      const list = secretsByOrder.get(key) || [];
      list.push(String(item.secret_payload || ''));
      secretsByOrder.set(key, list);
    }
  }

  const pendingIds = (orders || [])
    .filter((o) => o.status === 'pending_payment')
    .map((o) => o.id);

  const paymentUrlByOrder = new Map<string, string>();
  if (pendingIds.length > 0) {
    const { data: paymentRows } = await supabase
      .from('payments')
      .select('order_id, payment_url, created_at')
      .in('order_id', pendingIds)
      .order('created_at', { ascending: false });

    for (const p of paymentRows || []) {
      const key = String(p.order_id || '');
      if (!key || paymentUrlByOrder.has(key)) continue;
      if (typeof p.payment_url === 'string' && p.payment_url.startsWith('https://')) {
        paymentUrlByOrder.set(key, p.payment_url);
      }
    }
  }

  const allOrderIds = (orders || []).map((o) => String(o.id));
  const unreadChatByOrder = new Map<string, number>();
  const reviewByOrder = new Map<
    string,
    { id: string; rating: number; comment: string; createdAt: string }
  >();

  if (allOrderIds.length > 0) {
    const [{ data: unreadRows }, { data: reviewRows }] = await Promise.all([
      supabase
        .from('order_messages')
        .select('order_id')
        .in('order_id', allOrderIds)
        .neq('sender_role', 'buyer')
        .eq('is_read_by_buyer', false),
      supabase
        .from('product_reviews')
        .select('id, order_id, rating, comment, created_at')
        .in('order_id', allOrderIds),
    ]);

    for (const r of unreadRows || []) {
      const key = String(r.order_id || '');
      if (!key) continue;
      unreadChatByOrder.set(key, (unreadChatByOrder.get(key) || 0) + 1);
    }

    for (const rv of reviewRows || []) {
      const key = String(rv.order_id || '');
      if (!key) continue;
      reviewByOrder.set(key, {
        id: String(rv.id),
        rating: Number(rv.rating),
        comment: String(rv.comment || ''),
        createdAt: String(rv.created_at),
      });
    }
  }

  return NextResponse.json({
    orders: (orders || []).map((o) => ({
      id: o.id,
      orderCode: o.order_code,
      productName: o.product_name_snapshot,
      fulfillmentType: o.fulfillment_type_snapshot,
      qty: o.qty,
      totalIdr: o.total_idr,
      robloxUsername: o.roblox_username,
      paymentMode: o.payment_mode,
      paymentProvider: o.payment_provider,
      paymentUrl: paymentUrlByOrder.get(String(o.id)) || null,
      unreadChatCount: unreadChatByOrder.get(String(o.id)) || 0,
      status: o.status,
      expiresAt: o.expires_at,
      createdAt: o.created_at,
      paidAt: o.paid_at,
      deliveredAt: o.delivered_at,
      autoCompleteAt: o.auto_complete_at,
      confirmedByBuyerAt: o.confirmed_by_buyer_at,
      completedAt: o.completed_at,
      digitalSecrets: secretsByOrder.get(String(o.id)) || [],
      review: reviewByOrder.get(String(o.id)) || null,
    })),
  });
}
