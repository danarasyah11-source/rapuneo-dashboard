import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Nama panggilan wajib diisi.').max(60),
  robloxUsername: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[A-Za-z0-9_]{3,20}$/.test(v), {
      message: 'Username Roblox harus 3-20 karakter huruf, angka, atau _.',
    })
    .optional()
    .default(''),
  phoneOrWa: z.string().trim().max(40).optional().default(''),
});

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: profile }, { data: adminRow }, { data: sellerRow }] = await Promise.all([
    supabase
      .from('buyer_profiles')
      .select('user_id, display_name, roblox_username, phone_or_wa, created_at, updated_at')
      .eq('user_id', buyer.userId)
      .maybeSingle(),
    supabase
      .from('admin_users')
      .select('user_id')
      .eq('user_id', buyer.userId)
      .maybeSingle(),
    supabase
      .from('seller_profiles')
      .select('status, shop_name')
      .eq('user_id', buyer.userId)
      .maybeSingle(),
  ]);

  const sellerStatus = (sellerRow?.status as 'pending' | 'approved' | 'rejected' | 'suspended' | undefined) ?? null;
  const shopName = sellerRow?.shop_name ? String(sellerRow.shop_name) : '';

  return NextResponse.json({
    profile: profile
      ? {
          userId: profile.user_id,
          email: buyer.email,
          displayName: profile.display_name,
          robloxUsername: profile.roblox_username || '',
          phoneOrWa: profile.phone_or_wa || '',
          isAdmin: Boolean(adminRow),
          sellerStatus,
          shopName,
        }
      : {
          userId: buyer.userId,
          email: buyer.email,
          displayName: buyer.email.split('@')[0] || 'Pembeli',
          robloxUsername: '',
          phoneOrWa: '',
          isAdmin: Boolean(adminRow),
          sellerStatus,
          shopName,
        },
  });
}

export async function PATCH(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data profil tidak valid.' },
      { status: 400 }
    );
  }

  const { displayName, robloxUsername, phoneOrWa } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const [{ data, error }, { data: adminRow }, { data: sellerRow }] = await Promise.all([
    supabase
      .from('buyer_profiles')
      .upsert(
        {
          user_id: buyer.userId,
          display_name: displayName,
          roblox_username: robloxUsername || null,
          phone_or_wa: phoneOrWa || '',
        },
        { onConflict: 'user_id' }
      )
      .select('user_id, display_name, roblox_username, phone_or_wa')
      .single(),
    supabase.from('admin_users').select('user_id').eq('user_id', buyer.userId).maybeSingle(),
    supabase.from('seller_profiles').select('status, shop_name').eq('user_id', buyer.userId).maybeSingle(),
  ]);

  if (error || !data) {
    return NextResponse.json({ error: 'Gagal menyimpan profil.' }, { status: 500 });
  }

  return NextResponse.json({
    profile: {
      userId: data.user_id,
      email: buyer.email,
      displayName: data.display_name,
      robloxUsername: data.roblox_username || '',
      phoneOrWa: data.phone_or_wa || '',
      isAdmin: Boolean(adminRow),
      sellerStatus: (sellerRow?.status as 'pending' | 'approved' | 'rejected' | 'suspended' | undefined) ?? null,
      shopName: sellerRow?.shop_name ? String(sellerRow.shop_name) : '',
    },
  });
}
