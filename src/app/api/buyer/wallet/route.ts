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
  const [{ data: wallets, error: walletErr }, { data: escrowOrders, error: escrowErr }] =
    await Promise.all([
      supabase
        .from('wallets')
        .select('id, wallet_type, currency, balance, updated_at')
        .eq('owner_id', buyer.userId)
        .in('wallet_type', ['USER_AVAILABLE', 'USER_PAYOUT_PENDING']),
      supabase
        .from('escrow_orders')
        .select(
          'id, order_code, buyer_id, seller_id, gross_amount, fee_amount, seller_net_amount, currency, status, auto_release_at, released_at, refunded_at, created_at'
        )
        .or(`buyer_id.eq.${buyer.userId},seller_id.eq.${buyer.userId}`)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

  if (walletErr || escrowErr) {
    return NextResponse.json({ error: 'Gagal memuat data dompet & escrow.' }, { status: 500 });
  }

  const walletRows = wallets || [];
  const walletIds = walletRows.map((w) => String(w.id));

  let ledgerEntries: Array<{
    id: number;
    walletId: string;
    escrowOrderId: string | null;
    amount: number;
    balanceAfter: number;
    entryCategory: string;
    description: string | null;
    createdAt: string;
  }> = [];

  if (walletIds.length > 0) {
    const { data: entries } = await supabase
      .from('ledger_entries')
      .select('id, wallet_id, escrow_order_id, amount, balance_after, entry_category, description, created_at')
      .in('wallet_id', walletIds)
      .order('created_at', { ascending: false })
      .limit(50);

    ledgerEntries = (entries || []).map((e) => ({
      id: Number(e.id),
      walletId: String(e.wallet_id),
      escrowOrderId: e.escrow_order_id ? String(e.escrow_order_id) : null,
      amount: Number(e.amount),
      balanceAfter: Number(e.balance_after),
      entryCategory: String(e.entry_category),
      description: e.description ? String(e.description) : null,
      createdAt: String(e.created_at),
    }));
  }

  const available = walletRows.find((w) => w.wallet_type === 'USER_AVAILABLE' && w.currency === 'IDR');
  const pending = walletRows.find((w) => w.wallet_type === 'USER_PAYOUT_PENDING' && w.currency === 'IDR');

  return NextResponse.json({
    currency: 'IDR',
    availableBalance: Number(available?.balance || 0),
    payoutPendingBalance: Number(pending?.balance || 0),
    wallets: walletRows.map((w) => ({
      id: String(w.id),
      walletType: String(w.wallet_type),
      currency: String(w.currency),
      balance: Number(w.balance),
      updatedAt: String(w.updated_at),
    })),
    escrowOrders: (escrowOrders || []).map((o) => ({
      id: String(o.id),
      orderCode: String(o.order_code),
      role: o.buyer_id === buyer.userId ? 'buyer' : 'seller',
      grossAmount: Number(o.gross_amount),
      feeAmount: Number(o.fee_amount),
      sellerNetAmount: Number(o.seller_net_amount),
      currency: String(o.currency),
      status: String(o.status),
      autoReleaseAt: o.auto_release_at,
      releasedAt: o.released_at,
      refundedAt: o.refunded_at,
      createdAt: String(o.created_at),
    })),
    ledgerEntries,
  });
}
