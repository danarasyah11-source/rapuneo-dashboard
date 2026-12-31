import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBuyer } from '@/lib/supabase/auth-buyer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const upsertSchema = z.object({
  productId: z.string().uuid('ID produk tidak valid.'),
  qty: z.number().int().min(1).max(100),
  robloxUsername: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[A-Za-z0-9_]{3,20}$/.test(v), {
      message: 'Username Roblox harus 3-20 karakter.',
    })
    .optional(),
});

const removeSchema = z.object({
  productId: z.string().uuid('ID produk tidak valid.'),
});

async function loadJoinedCart(userId: string) {
  const supabase = getSupabaseAdminClient();
  const [{ data: rows, error }, { data: catalog }] = await Promise.all([
    supabase
      .from('buyer_cart_items')
      .select('product_id, qty, roblox_username, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
    supabase.rpc('get_public_catalog'),
  ]);

  if (error) throw error;

  const catalogMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(catalog)) {
    for (const p of catalog as Record<string, unknown>[]) {
      catalogMap.set(String(p.id), p);
    }
  }

  return (rows || [])
    .map((row) => {
      const product = catalogMap.get(String(row.product_id));
      if (!product) return null;
      return {
        productId: String(row.product_id),
        qty: Number(row.qty) || 1,
        robloxUsername: row.roblox_username || '',
        slug: String(product.slug || ''),
        name: String(product.name || ''),
        categoryName: String(product.category_name || ''),
        priceIdr: Number(product.price_idr) || 0,
        availableStock: Number(product.available_stock) || 0,
        fulfillmentType: String(product.fulfillment_type || 'auto_stock') as
          | 'auto_stock'
          | 'manual_queue',
        requiresRobloxUsername: Boolean(product.requires_roblox_username),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

export async function GET(request: Request) {
  const buyer = await requireBuyer(request);
  if (!buyer) {
    return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  }
  try {
    const items = await loadJoinedCart(buyer.userId);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: 'Gagal memuat keranjang.' }, { status: 500 });
  }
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

  const parsed = upsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input keranjang tidak valid.' },
      { status: 400 }
    );
  }

  const { productId, qty, robloxUsername } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: targetProduct } = await supabase
    .from('products')
    .select('id, seller_id')
    .eq('id', productId)
    .maybeSingle();

  if (targetProduct?.seller_id && String(targetProduct.seller_id) === buyer.userId) {
    return NextResponse.json(
      { error: 'Kamu tidak bisa menambahkan produk tokomu sendiri ke keranjang.' },
      { status: 400 }
    );
  }

  const { data: existing } = await supabase
    .from('buyer_cart_items')
    .select('qty, roblox_username')
    .eq('user_id', buyer.userId)
    .eq('product_id', productId)
    .maybeSingle();

  const nextQty = Math.min(100, (existing ? Number(existing.qty) : 0) + qty);

  const { error } = await supabase.from('buyer_cart_items').upsert(
    {
      user_id: buyer.userId,
      product_id: productId,
      qty: nextQty,
      roblox_username:
        robloxUsername !== undefined
          ? robloxUsername || null
          : existing?.roblox_username || null,
    },
    { onConflict: 'user_id,product_id' }
  );

  if (error) {
    return NextResponse.json({ error: 'Gagal memperbarui keranjang.' }, { status: 400 });
  }

  try {
    const items = await loadJoinedCart(buyer.userId);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: 'Gagal memuat keranjang.' }, { status: 500 });
  }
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
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = upsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input keranjang tidak valid.' },
      { status: 400 }
    );
  }

  const { productId, qty, robloxUsername } = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: targetProduct } = await supabase
    .from('products')
    .select('id, seller_id')
    .eq('id', productId)
    .maybeSingle();

  if (targetProduct?.seller_id && String(targetProduct.seller_id) === buyer.userId) {
    return NextResponse.json(
      { error: 'Kamu tidak bisa menambahkan produk tokomu sendiri ke keranjang.' },
      { status: 400 }
    );
  }

  const { error } = await supabase.from('buyer_cart_items').upsert(
    {
      user_id: buyer.userId,
      product_id: productId,
      qty,
      roblox_username: robloxUsername !== undefined ? robloxUsername || null : undefined,
    },
    { onConflict: 'user_id,product_id' }
  );

  if (error) {
    return NextResponse.json({ error: 'Gagal mengubah item keranjang.' }, { status: 400 });
  }

  try {
    const items = await loadJoinedCart(buyer.userId);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: 'Gagal memuat keranjang.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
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

  const parsed = removeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'ID produk tidak valid.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase
    .from('buyer_cart_items')
    .delete()
    .eq('user_id', buyer.userId)
    .eq('product_id', parsed.data.productId);

  if (error) {
    return NextResponse.json({ error: 'Gagal menghapus item keranjang.' }, { status: 500 });
  }

  try {
    const items = await loadJoinedCart(buyer.userId);
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ error: 'Gagal memuat keranjang.' }, { status: 500 });
  }
}
