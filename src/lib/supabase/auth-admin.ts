import 'server-only';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';

export interface VerifiedAdmin {
  userId: string;
  email: string;
}

/**
 * Memverifikasi Bearer JWT Supabase Auth dari request `/api/admin/*`
 * lalu memastikan user_id terdaftar di tabel `public.admin_users`.
 */
export async function requireAdmin(request: Request): Promise<VerifiedAdmin | null> {
  if (!isSupabaseServerConfigured()) {
    return null;
  }

  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const token = match[1].trim();
  if (!token) return null;

  const supabase = getSupabaseAdminClient();
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) return null;

  const { data: allowRow, error: allowErr } = await supabase
    .from('admin_users')
    .select('user_id, email')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (allowErr || !allowRow) return null;

  return {
    userId: allowRow.user_id,
    email: allowRow.email,
  };
}
