import { NextResponse } from 'next/server';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import { getActivePaymentMode, getConfiguredProviderName, isMockPaySimulatorEnabled } from '@/lib/payments';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({
      configured: false,
      settings: {
        store_name: 'RAPUNEO',
        wa_number: process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890',
        qris_url: '/qris.png',
        payment_mode: getActivePaymentMode(),
        payment_provider: getConfiguredProviderName(),
        store_open: true,
        mock_simulator_enabled: isMockPaySimulatorEnabled(),
      },
      products: [],
      message: 'Supabase belum dikonfigurasi. Tambahkan env vars di Vercel Dashboard untuk memuat katalog live.',
    });
  }

  try {
    const supabase = getSupabaseAdminClient();
    const [
      { data: products, error: prodErr },
      { data: settings, error: setErr },
      { data: categories },
    ] = await Promise.all([
      supabase.rpc('get_public_catalog'),
      supabase
        .from('store_settings')
        .select('store_name, wa_number, qris_url, payment_mode, store_open, manual_instructions')
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('categories')
        .select('slug, name, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
    ]);

    if (prodErr) {
      return NextResponse.json({ error: 'Gagal memuat katalog produk.' }, { status: 500 });
    }
    if (setErr) {
      return NextResponse.json({ error: 'Gagal memuat pengaturan toko.' }, { status: 500 });
    }

    const effectiveMode =
      settings?.payment_mode || getActivePaymentMode();

    return NextResponse.json({
      configured: true,
      settings: {
        store_name: settings?.store_name || 'RAPUNEO',
        wa_number: settings?.wa_number || process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890',
        qris_url: settings?.qris_url || '/qris.png',
        payment_mode: effectiveMode,
        payment_provider: effectiveMode === 'manual_qris' ? 'manual' : getConfiguredProviderName(),
        store_open: settings?.store_open ?? true,
        manual_instructions: Array.isArray(settings?.manual_instructions)
          ? settings.manual_instructions
          : [],
        mock_simulator_enabled: isMockPaySimulatorEnabled(),
      },
      categories: Array.isArray(categories) ? categories : [],
      products: Array.isArray(products) ? products : [],
    });
  } catch {
    return NextResponse.json({ error: 'Terjadi kesalahan server saat memuat katalog.' }, { status: 500 });
  }
}
