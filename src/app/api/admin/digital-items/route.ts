import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const bulkAddSchema = z.object({
  productId: z.string().uuid(),
  lines: z.string().trim().min(1).max(20000),
});

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = bulkAddSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Data stok kode tidak valid.' }, { status: 400 });
  }

  const payloads = parsed.data.lines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 200);

  if (payloads.length === 0) {
    return NextResponse.json({ error: 'Minimal masukkan 1 kode/baris.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { data: prod } = await supabase
    .from('products')
    .select('id, fulfillment_type')
    .eq('id', parsed.data.productId)
    .maybeSingle();

  if (!prod || prod.fulfillment_type !== 'auto_stock') {
    return NextResponse.json(
      { error: 'Stok kode digital hanya untuk produk bertipe auto_stock.' },
      { status: 400 }
    );
  }

  const rows = payloads.map((secret_payload) => ({
    product_id: prod.id,
    secret_payload,
    status: 'available',
  }));

  const { error } = await supabase.from('digital_items').insert(rows);
  if (error) {
    return NextResponse.json({ error: 'Gagal menambahkan stok kode digital.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, added: rows.length });
}
