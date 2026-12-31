import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeApprovedSeller } from '@/lib/supabase/auth-seller';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const bulkAddSchema = z.object({
  productId: z.string().uuid('ID produk tidak valid.'),
  lines: z.string().trim().min(1, 'Masukkan minimal 1 baris kode.').max(20000),
});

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

  const parsed = bulkAddSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data stok kode tidak valid.' },
      { status: 400 }
    );
  }

  const payloads = parsed.data.lines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 200);

  if (payloads.length === 0) {
    return NextResponse.json({ error: 'Minimal masukkan 1 kode atau baris stok.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const { data: prod } = await supabase
    .from('products')
    .select('id, seller_id, fulfillment_type')
    .eq('id', parsed.data.productId)
    .maybeSingle();

  if (!prod || prod.seller_id !== auth.userId) {
    return NextResponse.json(
      { error: 'Produk tidak ditemukan atau bukan milik tokomu.' },
      { status: 404 }
    );
  }

  if (prod.fulfillment_type !== 'auto_stock') {
    return NextResponse.json(
      { error: 'Stok kode digital hanya untuk produk kirim otomatis (auto_stock).' },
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
