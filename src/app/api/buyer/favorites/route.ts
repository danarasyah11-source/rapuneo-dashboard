import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const toggleSchema = z.object({
  productId: z.string().uuid('ID produk tidak valid.'),
});

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('buyer_favorites')
    .select('product_id, created_at')
    .eq('user_id', buyer.userId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat favorit.' }, { status: 500 });
  }

  return NextResponse.json({
    productIds: Array.isArray(data) ? data.map((r) => String(r.product_id)) : [],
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
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'ID produk tidak valid.' }, { status: 400 });
  }

  const { productId } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: existing } = await supabase
    .from('buyer_favorites')
    .select('product_id')
    .eq('user_id', buyer.userId)
    .eq('product_id', productId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('buyer_favorites')
      .delete()
      .eq('user_id', buyer.userId)
      .eq('product_id', productId);

    if (error) {
      return NextResponse.json({ error: 'Gagal menghapus favorit.' }, { status: 500 });
    }
    return NextResponse.json({ favorited: false, productId });
  }

  const { error } = await supabase
    .from('buyer_favorites')
    .insert({ user_id: buyer.userId, product_id: productId });

  if (error) {
    return NextResponse.json({ error: 'Produk tidak ditemukan atau gagal disimpan.' }, { status: 400 });
  }

  return NextResponse.json({ favorited: true, productId });
}
