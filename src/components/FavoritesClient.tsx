'use client';

import Link from 'next/link';
import { Heart, ShoppingCart, ArrowRight } from 'lucide-react';
import { useApp } from '@/components/AppContext';
import type { PublicProduct } from '@/components/CatalogClient';
import { formatIDR } from '@/lib/format';

export default function FavoritesClient({ products }: { products: PublicProduct[] }) {
  const { accessToken, authLoading, favoriteIds, toggleFavorite, addToCart } = useApp();

  if (authLoading) {
    return (
      <div className="glass-card rounded-2xl p-6 text-center text-sm text-slate-400">
        Memuat daftar favorit...
      </div>
    );
  }

  if (!accessToken) {
    return (
      <div className="glass-card rounded-3xl p-6 text-center space-y-3 border border-slate-800 max-w-md mx-auto">
        <Heart className="w-8 h-8 text-rose-400 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-extrabold text-white">Produk Favorit</h1>
        <p className="text-xs sm:text-sm text-slate-300">
          Daftar atau masuk akun pembeli agar produk Roblox favoritmu tersimpan aman.
        </p>
        <Link
          href="/akun"
          className="inline-flex min-h-[44px] items-center justify-center px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold"
        >
          Daftar / Masuk Akun
        </Link>
      </div>
    );
  }

  const saved = products.filter((p) => favoriteIds.has(p.id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-white tracking-tight">Produk Favorit</h1>
        <span className="text-xs text-slate-400 tabular-nums">{saved.length} item</span>
      </div>

      {saved.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center space-y-3 border border-slate-800">
          <p className="text-sm font-bold text-slate-200">Belum ada produk favorit</p>
          <p className="text-xs text-slate-400">
            Ketuk ikon hati pada produk di Beranda untuk menyimpannya di sini.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
          >
            Jelajahi Katalog
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {saved.map((p) => (
            <article
              key={p.id}
              className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3 border border-slate-800"
            >
              <div className="min-w-0 space-y-0.5">
                <Link
                  href={`/produk/${p.slug}`}
                  className="block text-sm font-extrabold text-white hover:text-indigo-300 truncate"
                >
                  {p.name}
                </Link>
                <div className="text-xs text-slate-400">
                  {p.category_name} • Stok {p.available_stock}
                </div>
                <div className="text-sm font-extrabold text-emerald-400 tabular-nums">
                  {formatIDR(p.price_idr)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={p.available_stock <= 0}
                  aria-label={`Tambah ${p.name} ke keranjang`}
                  onClick={() => addToCart({ productId: p.id, qty: 1 })}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                </button>
                <Link
                  href={`/produk/${p.slug}`}
                  aria-label={`Buka detail ${p.name}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                >
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  aria-label={`Hapus ${p.name} dari favorit`}
                  onClick={() => toggleFavorite(p.id)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-400 flex items-center justify-center cursor-pointer"
                >
                  <Heart className="w-4 h-4" fill="currentColor" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
