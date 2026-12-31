import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeApprovedSeller } from '@/lib/supabase/auth-seller';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { isSafeImageUrl } from '@/lib/media-validation';

export const dynamic = 'force-dynamic';

const createProductSchema = z.object({
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung.'),
  categorySlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug kategori tidak valid.')
    .default('robux-gift'),
  categoryName: z.string().trim().min(2).max(50).default('Robux & Gift Card'),
  description: z.string().trim().max(2000).optional().default(''),
  deliveryRules: z.string().trim().max(1000).optional().default(''),
  deliveryEta: z.string().trim().max(80).optional().default('Instan - 10 Menit'),
  fulfillmentType: z.enum(['auto_stock', 'manual_queue']),
  requiresRobloxUsername: z.boolean().optional().default(false),
  priceIdr: z.number().int().min(1000, 'Harga minimal Rp1.000.').max(999999999),
  manualStock: z.number().int().min(0).max(999999).optional().default(0),
  imageUrl: z
    .string()
    .trim()
    .refine((v) => isSafeImageUrl(v), {
      message: 'URL foto produk harus berupa HTTPS yang valid.',
    })
    .optional()
    .default(''),
});

const updateProductSchema = z.object({
  id: z.string().uuid('ID produk tidak valid.'),
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(100).optional(),
  priceIdr: z.number().int().min(1000, 'Harga minimal Rp1.000.').max(999999999).optional(),
  manualStock: z.number().int().min(0).max(999999).optional(),
  isActive: z.boolean().optional(),
  deliveryEta: z.string().trim().max(80).optional(),
  deliveryRules: z.string().trim().max(1000).optional(),
  description: z.string().trim().max(2000).optional(),
  imageUrl: z
    .string()
    .trim()
    .refine((v) => isSafeImageUrl(v), {
      message: 'URL foto produk harus berupa HTTPS yang valid.',
    })
    .optional(),
});

export async function GET(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseAdminClient();
  const { data: products, error } = await supabase
    .from('products')
    .select(
      'id, slug, name, description, delivery_rules, delivery_eta, fulfillment_type, requires_roblox_username, price_idr, manual_stock, image_url, is_active, created_at, categories(name, slug)'
    )
    .eq('seller_id', auth.userId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'Gagal memuat daftar produk toko.' }, { status: 500 });
  }

  const prodList = products || [];
  const productIds = prodList.map((p) => String(p.id));
  const stockCounts = new Map<string, { available: number; reserved: number; sold: number }>();

  if (productIds.length > 0) {
    const { data: stockRows } = await supabase
      .from('digital_items')
      .select('product_id, status')
      .in('product_id', productIds);

    for (const row of stockRows || []) {
      const pid = String(row.product_id);
      const cur = stockCounts.get(pid) || { available: 0, reserved: 0, sold: 0 };
      if (row.status === 'available') cur.available += 1;
      else if (row.status === 'reserved') cur.reserved += 1;
      else if (row.status === 'sold') cur.sold += 1;
      stockCounts.set(pid, cur);
    }
  }

  return NextResponse.json({
    products: prodList.map((p) => ({
      ...p,
      digitalCounts: stockCounts.get(String(p.id)) || { available: 0, reserved: 0, sold: 0 },
    })),
  });
}

export async function POST(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = createProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data produk tidak valid.' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = getSupabaseAdminClient();

  const { data: existingCat } = await supabase
    .from('categories')
    .select('id')
    .eq('slug', d.categorySlug)
    .maybeSingle();

  let categoryId = existingCat?.id as string | undefined;
  if (!categoryId) {
    const { data: createdCat, error: catErr } = await supabase
      .from('categories')
      .insert({ slug: d.categorySlug, name: d.categoryName, is_active: true })
      .select('id')
      .single();
    if (catErr || !createdCat) {
      return NextResponse.json({ error: 'Gagal menyiapkan kategori produk.' }, { status: 500 });
    }
    categoryId = String(createdCat.id);
  }

  const { data: prod, error: prodErr } = await supabase
    .from('products')
    .insert({
      category_id: categoryId,
      seller_id: auth.userId,
      slug: d.slug,
      name: d.name,
      description: d.description,
      delivery_rules: d.deliveryRules,
      delivery_eta: d.deliveryEta,
      fulfillment_type: d.fulfillmentType,
      requires_roblox_username:
        d.fulfillmentType === 'manual_queue' ? true : d.requiresRobloxUsername,
      price_idr: d.priceIdr,
      manual_stock: d.fulfillmentType === 'manual_queue' ? d.manualStock : 0,
      image_url: d.imageUrl || '',
      is_active: true,
    })
    .select('id, slug, name, image_url')
    .single();

  if (prodErr) {
    if (prodErr.code === '23505') {
      return NextResponse.json({ error: 'Slug produk sudah dipakai. Gunakan slug lain.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Gagal menyimpan produk baru.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, product: prod }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await authorizeApprovedSeller(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const parsed = updateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data pembaruan produk tidak valid.' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const patch: Record<string, unknown> = {};
  if (d.name !== undefined) patch.name = d.name;
  if (d.priceIdr !== undefined) patch.price_idr = d.priceIdr;
  if (d.manualStock !== undefined) patch.manual_stock = d.manualStock;
  if (d.isActive !== undefined) patch.is_active = d.isActive;
  if (d.deliveryEta !== undefined) patch.delivery_eta = d.deliveryEta;
  if (d.deliveryRules !== undefined) patch.delivery_rules = d.deliveryRules;
  if (d.description !== undefined) patch.description = d.description;
  if (d.imageUrl !== undefined) patch.image_url = d.imageUrl;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Tidak ada perubahan yang dikirim.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { data: updated, error } = await supabase
    .from('products')
    .update(patch)
    .eq('id', d.id)
    .eq('seller_id', auth.userId)
    .select('id')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'Gagal memperbarui produk.' }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: 'Produk tidak ditemukan atau bukan milik tokomu.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
