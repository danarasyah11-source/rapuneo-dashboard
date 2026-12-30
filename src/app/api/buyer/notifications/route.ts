import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const readSchema = z.object({
  all: z.boolean().optional(),
  notificationId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('buyer_notifications')
    .select('id, order_id, title, body, is_read, created_at')
    .eq('user_id', buyer.userId)
    .order('created_at', { ascending: false })
    .limit(40);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat notifikasi.' }, { status: 500 });
  }

  const notifications = (data || []).map((n) => ({
    id: String(n.id),
    orderId: n.order_id ? String(n.order_id) : null,
    title: String(n.title),
    body: String(n.body || ''),
    isRead: Boolean(n.is_read),
    createdAt: String(n.created_at),
  }));

  return NextResponse.json({
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  });
}

export async function PATCH(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = readSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  let query = supabase
    .from('buyer_notifications')
    .update({ is_read: true })
    .eq('user_id', buyer.userId);

  if (!parsed.data.all && parsed.data.notificationId) {
    query = query.eq('id', parsed.data.notificationId);
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json({ error: 'Gagal menandai notifikasi.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
