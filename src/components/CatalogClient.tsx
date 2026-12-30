'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, PackageCheck, Search, ShieldCheck, Zap } from 'lucide-react';

export interface PublicProduct {
  id: string;
  slug: string;
  category_slug: string;
  category_name: string;
  name: string;
  description: string;
  delivery_rules: string;
  delivery_eta: string;
  fulfillment_type: 'auto_stock' | 'manual_queue';
  requires_roblox_username: boolean;
  price_idr: number;
  available_stock: number;
  image_url: string;
}

interface CatalogClientProps {
  initialProducts: PublicProduct[];
  configured: boolean;
  storeOpen: boolean;
  paymentMode: 'auto_gateway' | 'manual_qris';
  paymentProvider: string;
}

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export default function CatalogClient({
  initialProducts,
  configured,
  storeOpen,
  paymentMode,
  paymentProvider,
}: CatalogClientProps) {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of initialProducts) {
      map.set(p.category_slug, p.category_name);
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [initialProducts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialProducts.filter((p) => {
      const matchCat = selectedCategory === 'ALL' || p.category_slug === selectedCategory;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category_name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [initialProducts, query, selectedCategory]);

  return (
    <div className="space-y-6">
      {/* Compact Mobile-First Hero */}
      <section className="glass-card rounded-3xl p-5 sm:p-7 border border-indigo-500/20 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              storeOpen
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${storeOpen ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {storeOpen ? 'Toko Buka' : 'Toko Tutup Sementara'}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
            {paymentMode === 'manual_qris'
              ? 'Mode: QRIS Manual'
              : `Mode: ${paymentProvider === 'mock' ? 'Sandbox Mock Gateway' : paymentProvider}`}
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Marketplace Produk Digital <span className="text-emerald-400">Roblox</span>
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
            Kode voucher/akun terbuka otomatis setelah pembayaran terkonfirmasi server, serta
            antrean transparan untuk trade &amp; gift Robux.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-300 pt-1">
          <div className="flex items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-2">
            <Zap className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Stok kode otomatis terkunci</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
            <span>Anti double-send (idempotent)</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-2">
            <PackageCheck className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Cek status kapan saja di HP</span>
          </div>
        </div>
      </section>

      {!configured && (
        <div
          role="status"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:text-sm text-amber-200 space-y-1"
        >
          <p className="font-bold">Database Supabase Belum Terhubung</p>
          <p className="text-amber-200/85">
            Branch kerangka migrasi sudah siap. Setelah kamu membuat project Supabase, jalankan{' '}
            <code className="px-1 py-0.5 rounded bg-slate-950/60 break-all">supabase/migrations/0001_init_marketplace.sql</code>{' '}
            lalu isi Environment Variables di Vercel Dashboard.
          </p>
        </div>
      )}

      {/* Search & Category Filter */}
      <search aria-label="Cari produk Roblox" className="space-y-3">
        <div className="relative">
          <label htmlFor="catalog-search" className="sr-only">
            Cari item, voucher, atau kategori Roblox
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="catalog-search"
            name="q"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari Gift Card, Robux, Blox Fruits..."
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="field-input pl-10"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 transition ${
              selectedCategory === 'ALL'
                ? 'bg-indigo-600 text-white border-indigo-400/60'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
          >
            Semua
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 transition ${
                selectedCategory === cat.slug
                  ? 'bg-indigo-600 text-white border-indigo-400/60'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </search>

      {/* Catalog Grid */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-bold text-slate-200">
            {configured ? 'Produk tidak ditemukan' : 'Katalog menunggu koneksi Supabase'}
          </p>
          <p className="text-xs text-slate-400">
            {configured
              ? 'Coba kata kunci lain atau ubah filter kategori.'
              : 'Tambahkan env vars Supabase & jalankan seed 0002_seed_sandbox.sql untuk uji coba.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => {
            const outOfStock = p.available_stock <= 0;
            const isAuto = p.fulfillment_type === 'auto_stock';

            return (
              <article
                key={p.id}
                className="glass-card rounded-2xl overflow-hidden flex flex-col justify-between border border-slate-800 hover:border-indigo-500/40 transition"
              >
                <div>
                  <div className="aspect-[16/9] bg-slate-900/90 relative overflow-hidden flex items-center justify-center border-b border-slate-800/80">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center px-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                          {p.category_name}
                        </span>
                      </div>
                    )}
                    <span
                      className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold border backdrop-blur-sm ${
                        isAuto
                          ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/40'
                          : 'bg-indigo-950/85 text-indigo-200 border-indigo-400/40'
                      }`}
                    >
                      {isAuto ? 'Kirim Otomatis' : 'Antrean Admin'}
                    </span>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-indigo-300 font-semibold truncate">{p.category_name}</span>
                      <span
                        className={`font-bold shrink-0 ${
                          outOfStock
                            ? 'text-rose-400'
                            : p.available_stock <= 3
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                        }`}
                      >
                        {outOfStock ? 'Habis' : `Stok ${p.available_stock}`}
                      </span>
                    </div>

                    <h2 className="text-base font-extrabold text-white leading-snug">{p.name}</h2>

                    {p.description && (
                      <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                        {p.description}
                      </p>
                    )}

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-0.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      <span>{p.delivery_eta}</span>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3 border-t border-slate-800/60">
                  <div>
                    <span className="block text-[10px] text-slate-500">Harga</span>
                    <span className="text-base font-extrabold text-emerald-400 tabular-nums">
                      {formatIdr(p.price_idr)}
                    </span>
                  </div>
                  <Link
                    href={`/produk/${p.slug}`}
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 ${
                      outOfStock
                        ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    }`}
                  >
                    <span>{outOfStock ? 'Lihat' : 'Detail & Beli'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
