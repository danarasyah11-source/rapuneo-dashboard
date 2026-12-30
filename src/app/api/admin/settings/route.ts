import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/supabase/auth-admin';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const updateSettingsSchema = z.object({
  storeOpen: z.boolean(),
  paymentMode: z.enum(['auto_gateway', 'manual_qris']),
  waNumber: z.string().regex(/^62\d{8,15}$/, 'Nomor WA harus format 62xxxxxxxxx.'),
  qrisUrl: z.string().trim().min(1).max(500),
});

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  const supabase = getSupabaseAdminClient();
  const { data } = await supabase
    .from('store_settings')
    .select('store_name, wa_number, qris_url, payment_mode, store_open')
    .eq('id', 1)
    .maybeSingle();

  return NextResponse.json({ settings: data });
}

export async function PUT(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Pengaturan tidak valid.' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from('store_settings').upsert({
    id: 1,
    store_name: 'RAPUNEO',
    store_open: d.storeOpen,
    payment_mode: d.paymentMode,
    wa_number: d.waNumber,
    qris_url: d.qrisUrl,
  });

  if (error) return NextResponse.json({ error: 'Gagal menyimpan pengaturan.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
