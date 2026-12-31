import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const adminSellerActionSchema = z.object({
  userId: z.string().uuid('ID user tidak valid.'),
  action: z.enum(['approve', 'reject', 'suspend']),
  reason: z.string().trim().max(300).optional().default(''),
});

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: sellers, error: sellerErr }, { data: settings }] = await Promise.all([
    supabase
      .from('seller_profiles')
      .select(
        'user_id, shop_name, shop_slug, description, wa_number, roblox_username, status, rejection_reason, approved_at, created_at, updated_at'
      )
      .order('created_at', { ascending: false }),
    supabase.from('store_settings').select('platform_fee_bps').eq('id', 1).maybeSingle(),
  ]);

  if (sellerErr) {
    return NextResponse.json({ error: 'Gagal memuat daftar penjual.' }, { status: 500 });
  }

  const sellerRows = sellers || [];
  const userIds = sellerRows.map((s) => String(s.user_id));

  const ownerMap = new Map<string, string>();
  const productCountMap = new Map<string, number>();

  if (userIds.length > 0) {
    const [{ data: buyers }, { data: prodRows }] = await Promise.all([
      supabase.from('buyer_profiles').select('user_id, display_name').in('user_id', userIds),
      supabase.from('products').select('seller_id').in('seller_id', userIds),
    ]);

    for (const b of buyers || []) {
      ownerMap.set(String(b.user_id), String(b.display_name || 'Pembeli'));
    }
    for (const p of prodRows || []) {
      if (!p.seller_id) continue;
      const key = String(p.seller_id);
      productCountMap.set(key, (productCountMap.get(key) || 0) + 1);
    }
  }

  return NextResponse.json({
    platformFeeBps: Number(settings?.platform_fee_bps ?? 500),
    sellers: sellerRows.map((s) => ({
      userId: String(s.user_id),
      ownerName: ownerMap.get(String(s.user_id)) || 'Pengguna',
      shopName: String(s.shop_name),
      shopSlug: String(s.shop_slug),
      description: String(s.description || ''),
      waNumber: String(s.wa_number),
      robloxUsername: s.roblox_username ? String(s.roblox_username) : '',
      status: String(s.status),
      rejectionReason: String(s.rejection_reason || ''),
      productCount: productCountMap.get(String(s.user_id)) || 0,
      approvedAt: s.approved_at,
      createdAt: String(s.created_at),
      updatedAt: String(s.updated_at),
    })),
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
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = adminSellerActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Aksi tidak valid.' },
      { status: 400 }
    );
  }

  const { userId, action, reason } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: existing, error: findErr } = await supabase
    .from('seller_profiles')
    .select('user_id, shop_name, status')
    .eq('user_id', userId)
    .maybeSingle();

  if (findErr || !existing) {
    return NextResponse.json({ error: 'Data penjual tidak ditemukan.' }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  let updatePayload: Record<string, unknown>;
  let notifTitle = '';
  let notifBody = '';

  if (action === 'approve') {
    updatePayload = {
      status: 'approved',
      approved_at: nowIso,
      rejection_reason: '',
    };
    notifTitle = `Toko "${existing.shop_name}" disetujui`;
    notifBody = 'Selamat! Sekarang kamu bisa membuka Dashboard Penjual (/penjual) untuk menambah produk.';
  } else if (action === 'reject') {
    const cleanReason = reason || 'Data toko belum memenuhi syarat. Perbaiki lalu ajukan ulang.';
    updatePayload = {
      status: 'rejected',
      approved_at: null,
      rejection_reason: cleanReason,
    };
    notifTitle = `Pengajuan toko "${existing.shop_name}" ditolak`;
    notifBody = cleanReason;
  } else {
    const cleanReason = reason || 'Toko disuspend sementara oleh Admin.';
    updatePayload = {
      status: 'suspended',
      rejection_reason: cleanReason,
    };
    notifTitle = `Toko "${existing.shop_name}" disuspend`;
    notifBody = cleanReason;
  }

  const { error: updErr } = await supabase
    .from('seller_profiles')
    .update(updatePayload)
    .eq('user_id', userId);

  if (updErr) {
    return NextResponse.json({ error: 'Gagal memperbarui status penjual.' }, { status: 500 });
  }

  if (action === 'approve') {
    try {
      await Promise.all([
        supabase.rpc('ensure_user_wallet', {
          p_owner_id: userId,
          p_wallet_type: 'USER_AVAILABLE',
          p_currency: 'IDR',
        }),
        supabase.rpc('ensure_user_wallet', {
          p_owner_id: userId,
          p_wallet_type: 'USER_PAYOUT_PENDING',
          p_currency: 'IDR',
        }),
      ]);
    } catch {
      // Wallet creation can be retried later when escrow releases funds
    }
  }

  try {
    await supabase.from('buyer_notifications').insert({
      user_id: userId,
      title: notifTitle,
      body: notifBody,
    });
  } catch {
    // Non-blocking notification
  }

  return NextResponse.json({
    ok: true,
    status: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'suspended',
  });
}
