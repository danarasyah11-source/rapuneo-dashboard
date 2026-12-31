import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { isSafeImageUrl } from '@/lib/media-validation';

export const dynamic = 'force-dynamic';

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung.'),
  categorySlug: z.string().trim().min(2).max(50).default('robux-gift'),
  categoryName: z.string().trim().min(2).max(50).default('Robux & Gift Card'),
  description: z.string().trim().max(2000).optional().default(''),
  deliveryRules: z.string().trim().max(1000).optional().default(''),
  deliveryEta: z.string().trim().max(80).optional().default('Instan - 10 Menit'),
  fulfillmentType: z.enum(['auto_stock', 'manual_queue']),
  requiresRobloxUsername: z.boolean().optional().default(false),
  priceIdr: z.number().int().min(0).max(999999999),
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

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  const supabase = getSupabaseAdminClient();
  const { data: products, error } = await supabase
    .from('products')
    .select(
      'id, slug, name, description, delivery_rules, delivery_eta, fulfillment_type, requires_roblox_username, price_idr, manual_stock, image_url, is_active, created_at, categories(name, slug)'
    )
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: 'Gagal memuat produk.' }, { status: 500 });

  const { data: stockRows } = await supabase
    .from('digital_items')
    .select('product_id, status');

  const stockCounts = new Map<string, { available: number; reserved: number; sold: number }>();
  for (const row of stockRows || []) {
    const pid = String(row.product_id);
    const cur = stockCounts.get(pid) || { available: 0, reserved: 0, sold: 0 };
    if (row.status === 'available') cur.available += 1;
    else if (row.status === 'reserved') cur.reserved += 1;
    else if (row.status === 'sold') cur.sold += 1;
    stockCounts.set(pid, cur);
  }

  return NextResponse.json({
    products: (products || []).map((p) => ({
      ...p,
      digitalCounts: stockCounts.get(p.id) || { available: 0, reserved: 0, sold: 0 },
    })),
  });
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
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

  // Pastikan kategori tersedia
  const { data: cat, error: catErr } = await supabase
    .from('categories')
    .upsert({ slug: d.categorySlug, name: d.categoryName, is_active: true }, { onConflict: 'slug' })
    .select('id')
    .single();

  if (catErr || !cat) {
    return NextResponse.json({ error: 'Gagal menyiapkan kategori.' }, { status: 500 });
  }

  const { data: prod, error: prodErr } = await supabase
    .from('products')
    .insert({
      category_id: cat.id,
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
    return NextResponse.json(
      { error: prodErr.code === '23505' ? 'Slug produk sudah dipakai.' : 'Gagal menyimpan produk.' },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, product: prod });
}

const updateProductSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, 'Nama produk minimal 2 karakter.').max(100).optional(),
  priceIdr: z.number().int().min(0).max(999999999).optional(),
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

export async function PATCH(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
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
    return NextResponse.json({ error: 'Tidak ada field yang diubah.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from('products').update(patch).eq('id', d.id);
  if (error) {
    return NextResponse.json({ error: 'Gagal memperbarui produk.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

