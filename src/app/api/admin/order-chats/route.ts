import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data: msgRows, error } = await supabase
    .from('order_messages')
    .select('id, order_id, sender_role, message, is_read_by_admin, created_at')
    .order('created_at', { ascending: false })
    .limit(400);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pantauan chat pesanan.' }, { status: 500 });
  }

  const rows = (msgRows || []).slice().reverse();
  const orderIds = Array.from(new Set(rows.map((r) => String(r.order_id))));

  if (orderIds.length === 0) {
    return NextResponse.json({ threads: [], unreadTotal: 0 });
  }

  const { data: orderRows } = await supabase
    .from('orders')
    .select('id, order_code, product_name_snapshot, status, total_idr, buyer_user_id, seller_id, buyer_contact, roblox_username')
    .in('id', orderIds);

  const buyerIds = Array.from(
    new Set((orderRows || []).map((o) => (o.buyer_user_id ? String(o.buyer_user_id) : '')).filter(Boolean))
  );
  const sellerIds = Array.from(
    new Set((orderRows || []).map((o) => (o.seller_id ? String(o.seller_id) : '')).filter(Boolean))
  );

  const [{ data: buyerProfiles }, { data: sellerProfiles }] = await Promise.all([
    buyerIds.length > 0
      ? supabase.from('buyer_profiles').select('user_id, display_name').in('user_id', buyerIds)
      : Promise.resolve({ data: [] }),
    sellerIds.length > 0
      ? supabase.from('seller_profiles').select('user_id, shop_name').in('user_id', sellerIds)
      : Promise.resolve({ data: [] }),
  ]);

  const buyerNameMap = new Map<string, string>();
  for (const bp of buyerProfiles || []) {
    buyerNameMap.set(String(bp.user_id), String(bp.display_name || 'Pembeli'));
  }

  const shopNameMap = new Map<string, string>();
  for (const sp of sellerProfiles || []) {
    shopNameMap.set(String(sp.user_id), String(sp.shop_name || 'Penjual'));
  }

  const orderMap = new Map<string, (typeof orderRows extends Array<infer T> | null ? T : never)>();
  for (const o of orderRows || []) {
    orderMap.set(String(o.id), o);
  }

  const threadsMap = new Map<
    string,
    {
      orderId: string;
      orderCode: string;
      productName: string;
      shopName: string;
      buyerName: string;
      buyerContact: string;
      robloxUsername: string | null;
      status: string;
      totalIdr: number;
      unreadCount: number;
      messageCount: number;
      lastMessage: string;
      lastSenderRole: 'buyer' | 'seller' | 'admin';
      lastMessageAt: string;
    }
  >();

  for (const m of rows) {
    const orderId = String(m.order_id);
    const ord = orderMap.get(orderId);
    if (!ord) continue;

    let thread = threadsMap.get(orderId);
    if (!thread) {
      const buyerKey = ord.buyer_user_id ? String(ord.buyer_user_id) : '';
      const sellerKey = ord.seller_id ? String(ord.seller_id) : '';
      thread = {
        orderId,
        orderCode: String(ord.order_code),
        productName: String(ord.product_name_snapshot),
        shopName: shopNameMap.get(sellerKey) || 'RAPUNEO Official',
        buyerName: buyerNameMap.get(buyerKey) || String(ord.buyer_contact || 'Pembeli'),
        buyerContact: String(ord.buyer_contact || ''),
        robloxUsername: ord.roblox_username ? String(ord.roblox_username) : null,
        status: String(ord.status),
        totalIdr: Number(ord.total_idr || 0),
        unreadCount: 0,
        messageCount: 0,
        lastMessage: '',
        lastSenderRole: m.sender_role as 'buyer' | 'seller' | 'admin',
        lastMessageAt: String(m.created_at),
      };
      threadsMap.set(orderId, thread);
    }

    thread.messageCount += 1;
    if (!m.is_read_by_admin && m.sender_role !== 'admin') {
      thread.unreadCount += 1;
    }
    thread.lastMessage = String(m.message);
    thread.lastSenderRole = m.sender_role as 'buyer' | 'seller' | 'admin';
    thread.lastMessageAt = String(m.created_at);
  }

  const threads = Array.from(threadsMap.values()).sort((a, b) =>
    b.lastMessageAt.localeCompare(a.lastMessageAt)
  );

  return NextResponse.json({
    threads,
    unreadTotal: threads.reduce((sum, t) => sum + t.unreadCount, 0),
  });
}
