import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const replySchema = z.object({
  userId: z.string().uuid('User ID tidak valid.'),
  message: z.string().trim().min(1, 'Tulis balasan terlebih dahulu.').max(1000),
});

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('support_messages')
    .select('id, user_id, sender_role, message, is_read_by_admin, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pesan pembeli.' }, { status: 500 });
  }

  return NextResponse.json({ messages: data || [] });
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Input tidak valid.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      user_id: parsed.data.userId,
      sender_role: 'admin',
      message: parsed.data.message,
      is_read_by_buyer: false,
      is_read_by_admin: true,
    })
    .select('id, user_id, sender_role, message, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Gagal mengirim balasan.' }, { status: 500 });
  }

  await supabase.from('support_messages')
    .update({ is_read_by_admin: true })
    .eq('user_id', parsed.data.userId)
    .eq('sender_role', 'buyer')
    .eq('is_read_by_admin', false);

  return NextResponse.json({ message: data });
}
