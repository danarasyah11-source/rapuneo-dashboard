import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSellerProfile, type SellerProfileRecord } from '@/lib/supabase/auth-seller';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const sellerProfileSchema = z.object({
  shopName: z
    .string()
    .trim()
    .min(2, 'Nama toko minimal 2 karakter.')
    .max(60, 'Nama toko maksimal 60 karakter.'),
  shopSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Slug toko minimal 2 karakter.')
    .max(60, 'Slug toko maksimal 60 karakter.')
    .regex(/^[a-z0-9-]+$/, 'Slug toko hanya boleh huruf kecil, angka, dan tanda hubung (-).'),
  description: z
    .string()
    .trim()
    .max(500, 'Deskripsi toko maksimal 500 karakter.')
    .optional()
    .default(''),
  waNumber: z
    .string()
    .trim()
    .regex(/^62[0-9]{8,15}$/, 'Nomor WhatsApp harus format 62xxxxxxxxx (10-17 digit).'),
  robloxUsername: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[A-Za-z0-9_]{3,20}$/.test(v), {
      message: 'Username Roblox harus 3-20 karakter huruf, angka, atau _.',
    })
    .optional()
    .default(''),
});

function formatSellerResponse(row: SellerProfileRecord) {
  return {
    userId: row.user_id,
    shopName: row.shop_name,
    shopSlug: row.shop_slug,
    description: row.description || '',
    waNumber: row.wa_number,
    robloxUsername: row.roblox_username || '',
    status: row.status,
    rejectionReason: row.rejection_reason || '',
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const seller = await getSellerProfile(buyer.userId);
  return NextResponse.json({
    seller: seller ? formatSellerResponse(seller) : null,
  });
}

export async function POST(request: Request) {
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

  const parsed = sellerProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data toko tidak valid.' },
      { status: 400 }
    );
  }

  const { shopName, shopSlug, description, waNumber, robloxUsername } = parsed.data;
  const supabase = getSupabaseAdminClient();
  const existing = await getSellerProfile(buyer.userId);

  if (existing?.status === 'suspended') {
    return NextResponse.json(
      { error: 'Toko sedang disuspend oleh Admin dan tidak dapat diubah saat ini.' },
      { status: 403 }
    );
  }

  if (existing) {
    // Existing approved seller only updates metadata (cannot reset/downgrade status).
    // Existing rejected seller re-applies: status resets to 'pending' and reason clears.
    const updatePayload: Record<string, unknown> = {
      shop_name: shopName,
      shop_slug: shopSlug,
      description,
      wa_number: waNumber,
      roblox_username: robloxUsername || null,
    };

    if (existing.status === 'rejected') {
      updatePayload.status = 'pending';
      updatePayload.rejection_reason = '';
      updatePayload.approved_at = null;
    }

    const { data, error } = await supabase
      .from('seller_profiles')
      .update(updatePayload)
      .eq('user_id', buyer.userId)
      .select(
        'user_id, shop_name, shop_slug, description, wa_number, roblox_username, status, rejection_reason, approved_at, created_at, updated_at'
      )
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'Slug toko sudah dipakai toko lain. Coba slug berbeda.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Gagal memperbarui data toko.' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      seller: formatSellerResponse(data as SellerProfileRecord),
    });
  }

  const { data, error } = await supabase
    .from('seller_profiles')
    .insert({
      user_id: buyer.userId,
      shop_name: shopName,
      shop_slug: shopSlug,
      description,
      wa_number: waNumber,
      roblox_username: robloxUsername || null,
      status: 'pending',
    })
    .select(
      'user_id, shop_name, shop_slug, description, wa_number, roblox_username, status, rejection_reason, approved_at, created_at, updated_at'
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Slug toko sudah dipakai toko lain. Coba slug berbeda.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Gagal mengirim pengajuan toko.' }, { status: 500 });
  }

  return NextResponse.json(
    {
      ok: true,
      seller: formatSellerResponse(data as SellerProfileRecord),
    },
    { status: 201 }
  );
}
