import 'server-only';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';

export interface VerifiedBuyer {
  userId: string;
  email: string;
}

/**
 * Verifies a Supabase Auth Bearer JWT for buyer endpoints (/api/buyer/*).
 * Never trusts client-sent user IDs or user_metadata for authorization.
 */
export async function requireBuyer(request: Request): Promise<VerifiedBuyer | null> {
  if (!isSupabaseServerConfigured()) {
    return null;
  }

  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  const token = match[1].trim();
  if (!token) return null;

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;

  return {
    userId: data.user.id,
    email: data.user.email || '',
  };
}

/**
 * Optional helper for routes that support both guest and logged-in buyers (e.g. /api/checkout).
 */
export async function getOptionalBuyer(request: Request): Promise<VerifiedBuyer | null> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader) return null;
  try {
    return await requireBuyer(request);
  } catch {
    return null;
  }
}
