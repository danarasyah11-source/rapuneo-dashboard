import 'server-only';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export type SellerStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface SellerProfileRecord {
  user_id: string;
  shop_name: string;
  shop_slug: string;
  description: string;
  wa_number: string;
  roblox_username: string | null;
  status: SellerStatus;
  rejection_reason: string;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VerifiedSeller {
  userId: string;
  email: string;
  seller: SellerProfileRecord;
}

export type SellerAuthResult =
  | { ok: true; userId: string; email: string; seller: SellerProfileRecord }
  | { ok: false; status: 401 | 403; error: string };

export async function getSellerProfile(userId: string): Promise<SellerProfileRecord | null> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('seller_profiles')
    .select(
      'user_id, shop_name, shop_slug, description, wa_number, roblox_username, status, rejection_reason, approved_at, created_at, updated_at'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data as SellerProfileRecord;
}

export async function authorizeApprovedSeller(request: Request): Promise<SellerAuthResult> {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return { ok: false, status: 401, error: 'Silakan masuk terlebih dahulu.' };
  }

  const seller = await getSellerProfile(buyer.userId);
  if (!seller) {
    return {
      ok: false,
      status: 403,
      error: 'Kamu belum mengajukan pembukaan toko di halaman Akun.',
    };
  }

  if (seller.status !== 'approved') {
    const msg =
      seller.status === 'pending'
        ? 'Pengajuan tokomu masih menunggu persetujuan Admin.'
        : seller.status === 'rejected'
          ? 'Pengajuan tokomu ditolak. Ajukan ulang dari halaman Akun.'
          : 'Tokomu sedang disuspend oleh Admin.';
    return { ok: false, status: 403, error: msg };
  }

  return {
    ok: true,
    userId: buyer.userId,
    email: buyer.email,
    seller,
  };
}

export async function requireApprovedSeller(request: Request): Promise<VerifiedSeller | null> {
  const res = await authorizeApprovedSeller(request);
  if (!res.ok) return null;
  return {
    userId: res.userId,
    email: res.email,
    seller: res.seller,
  };
}
