import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Clock, Info, ShieldCheck, Star, Zap } from 'lucide-react';
import CheckoutForm from '@/components/CheckoutForm';
import type { PublicProduct } from '@/components/CatalogClient';
import { StarDisplay } from '@/components/OrderReviewForm';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import {
  getActivePaymentMode,
  getConfiguredProviderName,
  isMockPaySimulatorEnabled,
  isPaymentSandboxMode,
} from '@/lib/payments';
import { computeRatingSummary, formatRatingScore } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (!isSupabaseServerConfigured()) {
    return (
      <div className="glass-card rounded-3xl p-6 space-y-3 text-center">
        <h1 className="text-lg font-extrabold text-white">Database Belum Terhubung</h1>
        <p className="text-sm text-slate-400">
          Hubungkan Supabase terlebih dahulu untuk membuka detail produk.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Katalog
        </Link>
      </div>
    );
  }

  const supabase = getSupabaseAdminClient();
  const [{ data: products }, { data: settings }] = await Promise.all([
    supabase.rpc('get_public_catalog'),
    supabase
      .from('store_settings')
      .select('store_open, payment_mode')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  const list = Array.isArray(products) ? (products as PublicProduct[]) : [];
  const product = list.find((p) => p.slug === slug);
  if (!product) {
    notFound();
  }

  const { data: reviewRows } = await supabase
    .from('product_reviews')
    .select('id, rating, comment, buyer_display_name, created_at')
    .eq('product_id', product.id)
    .order('created_at', { ascending: false })
    .limit(20);

  const reviews = reviewRows || [];
  const ratingSummary = computeRatingSummary(reviews.map((r) => Number(r.rating)));

  const isAuto = product.fulfillment_type === 'auto_stock';
  const envMode = getActivePaymentMode();
  const dbMode =
    (settings?.payment_mode as 'auto_gateway' | 'manual_qris' | undefined) || envMode;
  const defaultPaymentMode: 'auto_gateway' | 'manual_qris' =
    envMode === 'manual_qris' || dbMode === 'manual_qris' ? 'manual_qris' : 'auto_gateway';
  const paymentProvider =
    defaultPaymentMode === 'manual_qris' ? 'manual' : getConfiguredProviderName();
  const isSandbox = defaultPaymentMode === 'manual_qris' ? false : isPaymentSandboxMode();

  return (
    <div className="space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-300 hover:text-white min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Kembali ke Katalog</span>
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section className="glass-card rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-4">
          {product.image_url && (
            <div className="aspect-[16/9] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
              <img
                src={product.image_url}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              {product.category_name}
            </span>
            {product.shop_name && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900 text-slate-200 border border-slate-700">
                Toko: {product.shop_name}
              </span>
            )}
            {ratingSummary.count > 0 && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/35 inline-flex items-center gap-1 tabular-nums">
                <Star className="w-3 h-3 text-amber-400 fill-amber-400" aria-hidden="true" />
                <span>
                  {formatRatingScore(ratingSummary.avg)} ({ratingSummary.count})
                </span>
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${
                isAuto
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
              }`}
            >
              {isAuto ? (
                <>
                  <Zap className="w-3 h-3" aria-hidden="true" />
                  <span>auto_stock • Kode Otomatis</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  <span>manual_queue • Antrean Admin</span>
                </>
              )}
            </span>
          </div>

          <h1 className="text-2xl font-extrabold text-white tracking-tight">{product.name}</h1>

          <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
            {product.description || 'Produk digital Roblox resmi siap diproses.'}
          </p>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-bold text-slate-200">
              <Info className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
              <span>Aturan &amp; Estimasi Pengiriman</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              {product.delivery_rules ||
                (isAuto
                  ? 'Kode digital terkunci otomatis dan hanya terbuka di /cek-pesanan setelah pembayaran dikonfirmasi server.'
                  : 'Wajib mengisi Username Roblox yang benar. Admin mengirim item/Robux setelah status pembayaran lunas.')}
            </p>
            <div className="flex items-center gap-1.5 text-slate-400 pt-1">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Estimasi: <strong className="text-slate-200">{product.delivery_eta}</strong></span>
            </div>
          </div>
        </section>

        <CheckoutForm
          product={product}
          storeOpen={settings?.store_open ?? true}
          defaultPaymentMode={defaultPaymentMode}
          paymentProvider={paymentProvider}
          isSandbox={isSandbox}
          mockSimulatorEnabled={isMockPaySimulatorEnabled()}
        />
      </div>

      <section className="glass-card rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" aria-hidden="true" />
            <span>Ulasan Pembeli Terverifikasi</span>
          </h2>
          {ratingSummary.count > 0 && (
            <span className="text-xs font-bold text-amber-300 tabular-nums">
              Rata-rata {formatRatingScore(ratingSummary.avg)} / 5 dari {ratingSummary.count} ulasan
            </span>
          )}
        </div>

        {reviews.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-400">
            Belum ada ulasan untuk produk ini. Ulasan muncul otomatis setelah pembeli mengonfirmasi pesanan diterima.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reviews.map((rv) => (
              <article
                key={rv.id}
                className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white truncate">
                    {rv.buyer_display_name}
                  </span>
                  <StarDisplay rating={Number(rv.rating)} size="xs" />
                </div>
                {rv.comment && (
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                    {rv.comment}
                  </p>
                )}
                <p className="text-[11px] text-slate-500">
                  {new Date(rv.created_at).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
