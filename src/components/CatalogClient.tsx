'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  ArrowRight,
  Clock,
  CreditCard,
  Gem,
  Heart,
  LayoutGrid,
  MessageSquare,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  UserCircle2,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { formatIDR } from '@/lib/format';
import { formatRatingScore, type ReviewSummary } from '@/lib/reviews';

export interface PublicCategory {
  slug: string;
  name: string;
  sort_order?: number;
}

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
  seller_id?: string | null;
  shop_name?: string;
}

interface CatalogClientProps {
  initialProducts: PublicProduct[];
  initialCategories?: PublicCategory[];
  configured: boolean;
  storeOpen: boolean;
  paymentMode: 'auto_gateway' | 'manual_qris';
  paymentProvider: string;
  isSandbox?: boolean;
  ratingMap?: Record<string, ReviewSummary>;
}

function getCategoryStyle(slug: string) {
  const s = slug.toLowerCase();
  if (s.includes('gift') || s.includes('voucher')) {
    return {
      color: 'from-emerald-500/30 to-teal-500/25 border-emerald-400/40',
      placeholderBg: 'from-emerald-950 via-teal-950/90 to-slate-950',
      Icon: CreditCard,
      badge: 'Instan',
    };
  }
  if (s.includes('robux')) {
    return {
      color: 'from-sky-500/30 to-indigo-500/25 border-sky-400/40',
      placeholderBg: 'from-sky-950 via-indigo-950/90 to-slate-950',
      Icon: Gem,
      badge: '',
    };
  }
  if (s.includes('gamepass')) {
    return {
      color: 'from-violet-500/30 to-fuchsia-500/25 border-violet-400/40',
      placeholderBg: 'from-violet-950 via-indigo-950/90 to-slate-950',
      Icon: Sparkles,
      badge: '',
    };
  }
  if (s.includes('akun') || s.includes('account')) {
    return {
      color: 'from-rose-500/30 to-indigo-500/25 border-rose-400/40',
      placeholderBg: 'from-rose-950/90 via-slate-900 to-slate-950',
      Icon: UserCircle2,
      badge: '',
    };
  }
  if (s.includes('blox') || s.includes('item') || s.includes('trade')) {
    return {
      color: 'from-amber-500/30 to-orange-500/25 border-amber-400/40',
      placeholderBg: 'from-amber-950/80 via-slate-900 to-slate-950',
      Icon: ArrowLeftRight,
      badge: '',
    };
  }
  return {
    color: 'from-indigo-500/30 to-violet-500/25 border-indigo-400/40',
    placeholderBg: 'from-indigo-950 via-slate-900 to-slate-950',
    Icon: LayoutGrid,
    badge: '',
  };
}

export default function CatalogClient({
  initialProducts,
  initialCategories = [],
  configured,
  storeOpen,
  paymentMode,
  paymentProvider,
  isSandbox = false,
  ratingMap = {},
}: CatalogClientProps) {
  const { profile, searchQuery, setSearchQuery, favoriteIds, toggleFavorite, addToCart } = useApp();
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showTips, setShowTips] = useState(true);
  const [scrollRatio, setScrollRatio] = useState(0);
  const catRailRef = useRef<HTMLDivElement | null>(null);
  const catalogSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('rapuneo_hide_tips_v1') === '1') {
        setShowTips(false);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function dismissTips() {
    setShowTips(false);
    try {
      window.localStorage.setItem('rapuneo_hide_tips_v1', '1');
    } catch {
      // ignore
    }
  }

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of initialCategories) {
      map.set(c.slug, c.name);
    }
    for (const p of initialProducts) {
      if (!map.has(p.category_slug)) {
        map.set(p.category_slug, p.category_name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [initialCategories, initialProducts]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialProducts.filter((p) => {
      const matchCat = selectedCategory === 'ALL' || p.category_slug === selectedCategory;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category_name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [initialProducts, searchQuery, selectedCategory]);

  function handleCatRailScroll() {
    const el = catRailRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setScrollRatio(max > 0 ? Math.min(1, Math.max(0, el.scrollLeft / max)) : 0);
  }

  function jumpToCategory(keyword: string) {
    const match = categories.find(
      (c) =>
        c.slug.toLowerCase().includes(keyword) || c.name.toLowerCase().includes(keyword)
    );
    setSelectedCategory(match ? match.slug : 'ALL');
    catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const quickPicks = initialProducts.slice(0, 4);
  const paymentBadgeLabel =
    paymentMode === 'manual_qris'
      ? 'QRIS Manual'
      : isSandbox || paymentProvider === 'mock'
        ? 'QRIS Sandbox'
        : 'QRIS Otomatis';

  return (
    <div className="space-y-5">
      {/* Status Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            storeOpen
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${storeOpen ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}
          />
          {storeOpen ? 'Toko Buka' : 'Toko Tutup Sementara'}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${
            paymentMode !== 'manual_qris' && (isSandbox || paymentProvider === 'mock')
              ? 'bg-amber-500/15 text-amber-200 border-amber-400/40'
              : 'bg-indigo-500/15 text-indigo-200 border-indigo-400/35'
          }`}
        >
          <Zap
            className={`w-3 h-3 ${
              paymentMode !== 'manual_qris' && (isSandbox || paymentProvider === 'mock')
                ? 'text-amber-300'
                : 'text-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span>{paymentBadgeLabel}</span>
        </span>
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/90 text-slate-300 border border-slate-700/80">
          Khusus Roblox
        </span>
      </div>

      {/* Horizontal Promo Banner Carousel + Trust Strip */}
      <div className="space-y-2.5">
        <div
          className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1"
          role="region"
          aria-label="Highlight layanan RAPUNEO"
          tabIndex={0}
        >
          <article className="relative overflow-hidden rpn-banner-a border border-indigo-400/30 rounded-3xl p-4 sm:p-5 w-[228px] sm:flex-1 min-h-[196px] shrink-0 snap-start flex flex-col justify-between shadow-lg">
            <Zap
              className="absolute -right-4 -bottom-4 w-24 h-24 text-indigo-300/15 pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative space-y-2">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
                Instan 24 Jam
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                Kode Gift Card Otomatis
              </h2>
              <p className="text-xs text-slate-200/90 leading-relaxed">
                Kode langsung terbuka otomatis begitu pembayaran QRIS terkonfirmasi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jumpToCategory('robux')}
              className="relative mt-3 w-full min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white cursor-pointer transition"
            >
              Lihat Kode
            </button>
          </article>

          <article className="relative overflow-hidden rpn-banner-b border border-emerald-400/30 rounded-3xl p-4 sm:p-5 w-[228px] sm:flex-1 min-h-[196px] shrink-0 snap-start flex flex-col justify-between shadow-lg">
            <Sparkles
              className="absolute -right-4 -bottom-4 w-24 h-24 text-emerald-200/15 pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative space-y-2">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold">
                Antrean Jelas
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                Top Up &amp; Item Roblox
              </h2>
              <p className="text-xs text-emerald-50/90 leading-relaxed">
                Status pengiriman transparan + chat langsung dengan penjual di pesanan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jumpToCategory('gamepass')}
              className="relative mt-3 w-full min-h-[40px] rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-200/40 text-xs font-bold text-white cursor-pointer transition"
            >
              Cek Sekarang
            </button>
          </article>

          <article className="relative overflow-hidden rpn-banner-c border border-indigo-400/30 rounded-3xl p-4 sm:p-5 w-[228px] sm:flex-1 min-h-[196px] shrink-0 snap-start flex flex-col justify-between shadow-lg">
            <ShieldCheck
              className="absolute -right-4 -bottom-4 w-24 h-24 text-violet-200/15 pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative space-y-2">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-indigo-400/25 border border-indigo-300/40 text-indigo-100 text-[11px] font-bold">
                Aman &amp; Terpantau
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                Transaksi Terlindungi
              </h2>
              <p className="text-xs text-slate-200/90 leading-relaxed">
                Chat pembeli &amp; penjual dipantau otomatis oleh Admin RAPUNEO.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jumpToCategory('mini-war')}
              className="relative mt-3 w-full min-h-[40px] rounded-xl bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-300/40 text-xs font-bold text-white cursor-pointer transition"
            >
              Jelajahi
            </button>
          </article>
        </div>

        <div className="rounded-2xl bg-gradient-to-r from-indigo-950/80 via-slate-900/90 to-emerald-950/70 border border-indigo-400/25 px-3.5 py-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-100">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{paymentBadgeLabel}</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">•</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
            <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Chat Dipantau Admin</span>
          </span>
          <span className="text-slate-600" aria-hidden="true">•</span>
          <span className="font-semibold text-slate-200">Stok Terkunci Aman</span>
        </div>
      </div>

      {/* Horizontal Category Icon Rail + Progress Indicator */}
      <div className="space-y-2">
        <div
          ref={catRailRef}
          onScroll={handleCatRailScroll}
          className="flex gap-3 overflow-x-auto no-scrollbar pb-1 pt-1"
          role="region"
          aria-label="Kategori produk Roblox"
          tabIndex={0}
        >
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className="flex flex-col items-center gap-1.5 w-[72px] shrink-0 cursor-pointer group"
          >
            <span
              className={`relative w-[56px] h-[56px] rounded-2xl bg-gradient-to-br from-indigo-500/30 to-violet-500/25 border border-indigo-400/40 flex items-center justify-center transition ${
                selectedCategory === 'ALL'
                  ? 'ring-2 ring-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.35)]'
                  : 'group-hover:border-indigo-300/60'
              }`}
            >
              <LayoutGrid className="w-6 h-6 text-white" aria-hidden="true" />
            </span>
            <span
              className={`text-xs font-semibold leading-tight text-center ${
                selectedCategory === 'ALL' ? 'text-indigo-300' : 'text-slate-300'
              }`}
            >
              Semua
            </span>
          </button>

          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            const { color, Icon, badge } = getCategoryStyle(cat.slug);
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className="flex flex-col items-center gap-1.5 w-[76px] shrink-0 cursor-pointer group"
              >
                <span
                  className={`relative w-[56px] h-[56px] rounded-2xl bg-gradient-to-br ${color} border flex items-center justify-center transition ${
                    active
                      ? 'ring-2 ring-indigo-400 shadow-[0_0_20px_rgba(99,102,241,0.35)]'
                      : 'group-hover:brightness-110'
                  }`}
                >
                  {badge && (
                    <span className="absolute -top-1.5 -right-2 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none shadow">
                      {badge}
                    </span>
                  )}
                  <Icon className="w-6 h-6 text-white" aria-hidden="true" />
                </span>
                <span
                  className={`text-xs font-semibold leading-tight text-center line-clamp-2 ${
                    active ? 'text-indigo-300' : 'text-slate-300'
                  }`}
                >
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex justify-center" aria-hidden="true">
          <div className="w-20 h-1 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-transform duration-150"
              style={{ transform: `translateX(${scrollRatio * 100}%)` }}
            />
          </div>
        </div>
      </div>

      {/* Dismissible Tips Banner */}
      {showTips && (
        <div className="glass-card rounded-2xl p-3.5 border border-emerald-500/25 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-bold text-emerald-300">Tips Belanja Aman di RAPUNEO</div>
            <p className="text-xs text-slate-300 leading-snug">
              Lengkapi foto profil &amp; username Roblox di tab <strong className="text-white">Akun</strong>{' '}
              supaya checkout dan riwayat pesanan makin rapi.
            </p>
          </div>
          <button
            type="button"
            onClick={dismissTips}
            aria-label="Tutup banner tips"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {!configured && (
        <div
          role="status"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs sm:text-sm text-amber-200 space-y-1"
        >
          <p className="font-bold">Database Supabase Belum Terhubung Penuh</p>
          <p className="text-amber-200/85">
            Tambahkan <code className="px-1 py-0.5 rounded bg-slate-950/60 break-all">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
            di Vercel Environment Variables lalu redeploy untuk menampilkan katalog live.
          </p>
        </div>
      )}

      {/* Horizontal Quick Picks */}
      {quickPicks.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Pilihan Cepat</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSearchQuery('');
                catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer min-h-[36px] inline-flex items-center"
            >
              Lihat Semua
            </button>
          </div>
          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1"
            role="region"
            aria-label="Produk pilihan cepat"
            tabIndex={0}
          >
            {quickPicks.map((p) => {
              const isFav = favoriteIds.has(p.id);
              const isOwn = Boolean(profile?.userId && p.seller_id && profile.userId === p.seller_id);
              const { placeholderBg, Icon } = getCategoryStyle(p.category_slug);
              return (
                <article
                  key={`quick-${p.id}`}
                  className="glass-card rounded-2xl p-3.5 w-[262px] shrink-0 flex flex-col justify-between gap-3 border border-slate-800 hover:border-indigo-400/45 transition"
                >
                  <div className="flex items-start gap-2.5">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={p.name}
                        loading="lazy"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-700/80 shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-12 h-12 rounded-xl bg-gradient-to-br ${placeholderBg} border border-slate-700/70 flex items-center justify-center shrink-0`}
                        aria-hidden="true"
                      >
                        <Icon className="w-5 h-5 text-indigo-300" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/produk/${p.slug}`}
                        className="block text-sm font-extrabold text-white hover:text-indigo-300 truncate"
                      >
                        {p.name}
                      </Link>
                      <p className="text-xs text-slate-400 truncate">
                        {p.category_name} • {p.delivery_eta}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={isFav ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                      onClick={() => toggleFavorite(p.id)}
                      className={`min-w-[34px] min-h-[34px] rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 cursor-pointer ${
                        isFav ? 'text-rose-400' : 'text-slate-400 hover:text-rose-300'
                      }`}
                    >
                      <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
                      {formatIDR(p.price_idr)}
                    </span>
                    <button
                      type="button"
                      disabled={p.available_stock <= 0 || isOwn}
                      onClick={() => addToCart({ productId: p.id, qty: 1 })}
                      className="min-h-[36px] px-3 rounded-xl border border-indigo-400/50 bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-40 text-xs font-bold text-indigo-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isOwn ? 'Tokomu' : 'Keranjang'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Full Catalog Grid */}
      <section ref={catalogSectionRef} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
            {selectedCategory === 'ALL'
              ? 'Katalog Produk Roblox'
              : `Kategori: ${categories.find((c) => c.slug === selectedCategory)?.name || selectedCategory}`}
          </h1>
          <span className="text-xs text-slate-400 tabular-nums">{filtered.length} produk</span>
        </div>

        {filtered.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-bold text-slate-200">
              {configured ? 'Belum ada produk di filter ini' : 'Katalog menunggu koneksi Supabase'}
            </p>
            <p className="text-xs text-slate-400">
              {configured
                ? 'Coba kata kunci lain atau pilih kategori Semua.'
                : 'Setelah SUPABASE_SERVICE_ROLE_KEY diisi di Vercel, produk akan muncul otomatis.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((p) => {
              const outOfStock = p.available_stock <= 0;
              const isAuto = p.fulfillment_type === 'auto_stock';
              const isFav = favoriteIds.has(p.id);
              const isOwn = Boolean(profile?.userId && p.seller_id && profile.userId === p.seller_id);
              const { placeholderBg, Icon } = getCategoryStyle(p.category_slug);

              return (
                <article
                  key={p.id}
                  className="group glass-card rounded-3xl overflow-hidden flex flex-col justify-between border border-slate-800 hover:border-indigo-400/50 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(2,6,23,0.65)] transition-all duration-200"
                >
                  <div>
                    <div className="aspect-video bg-slate-900/90 relative overflow-hidden flex items-center justify-center border-b border-slate-800/80">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div
                          className={`w-full h-full bg-gradient-to-br ${placeholderBg} relative flex flex-col items-center justify-center gap-2 px-4`}
                        >
                          <div className="absolute inset-0 rpn-placeholder-grid opacity-60" aria-hidden="true" />
                          <span className="relative w-12 h-12 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm flex items-center justify-center">
                            <Icon className="w-6 h-6 text-indigo-200" aria-hidden="true" />
                          </span>
                          <span className="relative inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-bold bg-slate-950/60 text-indigo-200 border border-indigo-400/25">
                            {p.category_name}
                          </span>
                        </div>
                      )}
                      <div
                        className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/75 to-transparent pointer-events-none"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        aria-label={isFav ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                        onClick={() => toggleFavorite(p.id)}
                        className={`absolute top-2.5 left-2.5 min-w-[36px] min-h-[36px] rounded-xl bg-slate-950/80 border border-slate-700/80 flex items-center justify-center backdrop-blur-sm cursor-pointer transition ${
                          isFav ? 'text-rose-400' : 'text-slate-300 hover:text-rose-300'
                        }`}
                      >
                        <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      <span
                        className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border backdrop-blur-sm ${
                          isAuto
                            ? 'bg-emerald-950/85 text-emerald-300 border-emerald-500/45'
                            : 'bg-indigo-950/85 text-indigo-200 border-indigo-400/45'
                        }`}
                      >
                        {isAuto ? 'Kirim Otomatis' : 'Kirim Manual'}
                      </span>
                    </div>

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-indigo-300 font-semibold truncate">
                          {p.category_name}
                        </span>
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

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                            <span>{p.delivery_eta}</span>
                          </span>
                          {ratingMap[p.id] && ratingMap[p.id].count > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200 font-bold text-[11px] tabular-nums">
                              <Star className="w-3 h-3 text-amber-400 fill-amber-400" aria-hidden="true" />
                              <span>
                                {formatRatingScore(ratingMap[p.id].avg)} ({ratingMap[p.id].count})
                              </span>
                            </span>
                          )}
                        </div>
                        {p.shop_name && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-slate-300 font-semibold truncate max-w-[140px]">
                            {p.shop_name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-3 flex items-center justify-between gap-2 border-t border-slate-800/70">
                    <div>
                      <span className="block text-[11px] text-slate-400">Harga</span>
                      <span className="text-base font-extrabold text-emerald-400 tabular-nums">
                        {formatIDR(p.price_idr)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={outOfStock || isOwn}
                        title={isOwn ? 'Produk tokomu sendiri' : 'Tambah ke keranjang'}
                        aria-label={isOwn ? `Produk tokomu sendiri: ${p.name}` : `Tambah ${p.name} ke keranjang`}
                        onClick={() => addToCart({ productId: p.id, qty: 1 })}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 flex items-center justify-center cursor-pointer transition"
                      >
                        <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <Link
                        href={`/produk/${p.slug}`}
                        className={`min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition ${
                          outOfStock || isOwn
                            ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-emerald-500 text-white shadow-[0_6px_18px_rgba(99,102,241,0.3)]'
                        }`}
                      >
                        <span>{isOwn ? 'Tokomu' : outOfStock ? 'Lihat' : 'Beli'}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
