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
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pesan pembeli.' }, { status: 500 });
  }

  const rows = data || [];
  const userIds = Array.from(new Set(rows.map((r) => String(r.user_id))));

  const profileMap = new Map<string, { displayName: string; robloxUsername: string }>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from('buyer_profiles')
      .select('user_id, display_name, roblox_username')
      .in('user_id', userIds);

    for (const p of profiles || []) {
      profileMap.set(String(p.user_id), {
        displayName: String(p.display_name || 'Pembeli'),
        robloxUsername: String(p.roblox_username || ''),
      });
    }
  }

  const threadsMap = new Map<
    string,
    {
      userId: string;
      displayName: string;
      robloxUsername: string;
      unreadCount: number;
      lastMessageAt: string;
      messages: Array<{
        id: string;
        senderRole: 'buyer' | 'admin';
        message: string;
        isReadByAdmin: boolean;
        createdAt: string;
      }>;
    }
  >();

  for (const row of rows) {
    const userId = String(row.user_id);
    const prof = profileMap.get(userId);
    let thread = threadsMap.get(userId);
    if (!thread) {
      thread = {
        userId,
        displayName: prof?.displayName || `Pembeli ${userId.slice(0, 6)}`,
        robloxUsername: prof?.robloxUsername || '',
        unreadCount: 0,
        lastMessageAt: String(row.created_at),
        messages: [],
      };
      threadsMap.set(userId, thread);
    }
    const isUnread = row.sender_role === 'buyer' && !row.is_read_by_admin;
    if (isUnread) thread.unreadCount += 1;
    thread.lastMessageAt = String(row.created_at);
    thread.messages.push({
      id: String(row.id),
      senderRole: row.sender_role as 'buyer' | 'admin',
      message: String(row.message),
      isReadByAdmin: Boolean(row.is_read_by_admin),
      createdAt: String(row.created_at),
    });
  }

  const threads = Array.from(threadsMap.values()).sort((a, b) =>
    b.lastMessageAt.localeCompare(a.lastMessageAt)
  );

  return NextResponse.json({
    threads,
    unreadTotal: threads.reduce((s, t) => s + t.unreadCount, 0),
  });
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
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid.' },
      { status: 400 }
    );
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
    .select('id, user_id, sender_role, message, is_read_by_admin, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Gagal mengirim balasan.' }, { status: 500 });
  }

  await Promise.all([
    supabase
      .from('support_messages')
      .update({ is_read_by_admin: true })
      .eq('user_id', parsed.data.userId)
      .eq('sender_role', 'buyer')
      .eq('is_read_by_admin', false),
    supabase.from('buyer_notifications').insert({
      user_id: parsed.data.userId,
      title: 'Balasan baru dari Admin RAPUNEO',
      body: parsed.data.message.slice(0, 140),
    }),
  ]);

  return NextResponse.json({ message: data });
}
