import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  const supabase = getSupabaseAdminClient();
  const { data: logs, error } = await supabase
    .from('fulfillment_logs')
    .select('id, order_code, event_type, severity, message, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat log fulfillment.' }, { status: 500 });
  }

  return NextResponse.json({ logs: logs || [] });
}
