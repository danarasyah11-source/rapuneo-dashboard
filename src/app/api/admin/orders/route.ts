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
  const { data: orders, error } = await supabase
    .from('orders')
    .select(
      'id, order_code, product_id, product_name_snapshot, fulfillment_type_snapshot, qty, unit_price_idr, unique_code, total_idr, buyer_contact, roblox_username, payment_mode, payment_provider, status, admin_note, created_at, paid_at, fulfilled_at, completed_at'
    )
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat pesanan.' }, { status: 500 });
  }

  return NextResponse.json({ orders: orders || [] });
}
