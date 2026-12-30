import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const sendSchema = z.object({
  message: z.string().trim().min(1, 'Tulis pesan terlebih dahulu.').max(1000),
});

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('support_messages')
    .select('id, sender_role, message, is_read_by_buyer, created_at')
    .eq('user_id', buyer.userId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pesan.' }, { status: 500 });
  }

  const messages = (data || []).map((m) => ({
    id: String(m.id),
    senderRole: m.sender_role as 'buyer' | 'admin',
    message: String(m.message),
    isReadByBuyer: Boolean(m.is_read_by_buyer),
    createdAt: String(m.created_at),
  }));

  return NextResponse.json({
    messages,
    unreadCount: messages.filter((m) => m.senderRole === 'admin' && !m.isReadByBuyer).length,
  });
}

export async function POST(request: Request) {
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

  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      user_id: buyer.userId,
      sender_role: 'buyer',
      message: parsed.data.message,
      is_read_by_buyer: true,
      is_read_by_admin: false,
    })
    .select('id, sender_role, message, is_read_by_buyer, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Gagal mengirim pesan.' }, { status: 500 });
  }

  return NextResponse.json({
    message: {
      id: String(data.id),
      senderRole: data.sender_role as 'buyer' | 'admin',
      message: String(data.message),
      isReadByBuyer: Boolean(data.is_read_by_buyer),
      createdAt: String(data.created_at),
    },
  });
}

export async function PATCH(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase
    .from('support_messages')
    .update({ is_read_by_buyer: true })
    .eq('user_id', buyer.userId)
    .eq('sender_role', 'admin')
    .eq('is_read_by_buyer', false);

  if (error) {
    return NextResponse.json({ error: 'Gagal menandai pesan.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
