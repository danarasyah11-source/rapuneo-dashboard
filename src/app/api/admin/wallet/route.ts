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
  const [{ data: systemWallets, error: wErr }, { data: escrowOrders, error: eErr }] =
    await Promise.all([
      supabase
        .from('wallets')
        .select('id, wallet_type, currency, balance, allow_negative, version, updated_at')
        .is('owner_id', null)
        .order('wallet_type', { ascending: true }),
      supabase
        .from('escrow_orders')
        .select(
          'id, order_code, buyer_id, seller_id, gross_amount, fee_amount, seller_net_amount, currency, status, auto_release_at, released_at, refunded_at, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

  if (wErr || eErr) {
    return NextResponse.json({ error: 'Gagal memuat ringkasan wallet sistem.' }, { status: 500 });
  }

  return NextResponse.json({
    systemWallets: (systemWallets || []).map((w) => ({
      id: String(w.id),
      walletType: String(w.wallet_type),
      currency: String(w.currency),
      balance: Number(w.balance),
      allowNegative: Boolean(w.allow_negative),
      version: Number(w.version),
      updatedAt: String(w.updated_at),
    })),
    escrowOrders: escrowOrders || [],
  });
}
