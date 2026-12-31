'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  Bell,
  Gamepad2,
  Heart,
  Home,
  Mail,
  Menu,
  Search,
  ShoppingCart,
  User,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';
import HeaderOverlays from '@/components/HeaderOverlays';
import type { ReactNode } from 'react';

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    searchQuery,
    setSearchQuery,
    cartCount,
    unreadNotifCount,
    unreadMsgCount,
    openOverlay,
    toast,
  } = useApp();

  const isHome = pathname === '/';

  const bottomTabs = [
    { href: '/', label: 'Beranda', icon: Home, active: pathname === '/' },
    { href: '/favorit', label: 'Favorit', icon: Heart, active: pathname === '/favorit' },
    {
      href: '/cek-pesanan',
      label: 'Transaksi',
      icon: ArrowLeftRight,
      active: pathname === '/cek-pesanan',
    },
    { href: '/akun', label: 'Akun', icon: User, active: pathname === '/akun' || pathname === '/admin' },
  ];

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      {/* Sticky Top Header */}
      <header className="glass-nav shrink-0 z-20">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-2.5 pb-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => openOverlay('menu')}
                aria-label="Buka menu navigasi"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/90 border border-slate-800 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <Link
                href="/"
                className="inline-flex items-center gap-2 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-xl"
              >
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/20">
                  <Gamepad2 className="w-5 h-5 text-white" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm sm:text-base font-extrabold tracking-tight text-white leading-tight truncate">
                    RAPUNEO
                  </span>
                  <span className="block text-[11px] text-emerald-400 font-semibold leading-tight truncate">
                    Roblox Store
                  </span>
                </span>
              </Link>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openOverlay('region')}
                aria-label="Wilayah dan mata uang IDR"
                className="min-h-[40px] px-2.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:bg-slate-800 text-xs font-bold text-slate-200 cursor-pointer"
              >
                IDR
              </button>
              <button
                type="button"
                onClick={() => openOverlay('inbox')}
                aria-label="Pesan dan bantuan CS"
                className="relative min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/90 border border-slate-800 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <Mail className="w-4 h-4" aria-hidden="true" />
                {unreadMsgCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-500 text-white text-[10px] leading-[18px] font-bold">
                    {unreadMsgCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => openOverlay('notif')}
                aria-label="Notifikasi"
                className="relative min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/90 border border-slate-800 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-slate-950 text-[10px] leading-[18px] font-bold">
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => openOverlay('cart')}
                aria-label="Keranjang belanja"
                className="relative min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/90 border border-slate-800 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] leading-[18px] font-bold">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {isHome && (
            <search aria-label="Cari produk Roblox" className="relative block">
              <label htmlFor="header-catalog-search" className="sr-only">
                Cari Robux, Gift Card, Gamepass, atau Item Roblox
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="header-catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Robux, Gift Card, Gamepass, Item..."
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="field-input !min-h-[44px] pl-10"
              />
            </search>
          )}
        </div>
      </header>

      {/* Scrollable Middle View */}
      <main className="flex-1 min-h-0 overflow-y-auto scroll-pb-24">
        <div className="max-w-5xl mx-auto px-3.5 py-4 sm:px-6 sm:py-6">
          {children}
        </div>
        <footer className="border-t border-slate-800/80 bg-slate-950/60 mt-8">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-3 text-xs text-slate-400">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <div className="font-semibold text-slate-200">
                RAPUNEO <span className="text-slate-500 font-normal">• rapuneo.store</span>
              </div>
              <nav
                aria-label="Tautan kebijakan"
                className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5"
              >
                <Link href="/syarat-ketentuan" className="text-slate-300 hover:text-indigo-300 underline-offset-4 hover:underline transition py-1">
                  Syarat &amp; Ketentuan
                </Link>
                <Link href="/kebijakan-privasi" className="text-slate-300 hover:text-indigo-300 underline-offset-4 hover:underline transition py-1">
                  Kebijakan Privasi
                </Link>
                <Link href="/kebijakan-refund" className="text-slate-300 hover:text-indigo-300 underline-offset-4 hover:underline transition py-1">
                  Kebijakan Refund
                </Link>
              </nav>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-1.5 pt-2.5 border-t border-slate-800/60 text-slate-500">
              <p className="text-center sm:text-left">
                Marketplace Roblox Digital Goods — Tidak berafiliasi resmi dengan Roblox Corporation.
              </p>
              <a
                href="mailto:rapuneo@gmail.com"
                className="text-slate-400 hover:text-emerald-300 transition shrink-0"
              >
                rapuneo@gmail.com
              </a>
            </div>
          </div>
        </footer>
      </main>

      {/* Mandatory Sticky Bottom Navigation Bar (4 tabs) */}
      <nav aria-label="Navigasi bawah" className="glass-bottom-nav shrink-0 z-20">
        <div className="max-w-5xl mx-auto grid grid-cols-4 min-h-[58px]">
          {bottomTabs.map(({ href, label, icon: Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-xs transition ${
                active ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200 font-semibold'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Drawers & Modals */}
      <HeaderOverlays />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl text-xs font-bold shadow-xl z-40 max-w-[90vw] text-center ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white'
              : toast.tone === 'warning'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-emerald-600 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
