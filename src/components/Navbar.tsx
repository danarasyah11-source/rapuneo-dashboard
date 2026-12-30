'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gamepad2, PackageSearch, ShieldCheck } from 'lucide-react';

export default function Navbar() {
  const pathname = usePathname();

  const navClass = (href: string) =>
    pathname === href
      ? 'bg-indigo-600 text-white border-indigo-400/50'
      : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white';

  return (
    <header className="glass-nav sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-xl"
        >
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/25">
            <Gamepad2 className="w-5 h-5 text-white" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm sm:text-base font-extrabold tracking-tight text-white leading-tight truncate">
              RAPUNEO
            </span>
            <span className="block text-[10px] sm:text-[11px] text-emerald-400 font-semibold leading-tight truncate">
              Roblox Digital Store
            </span>
          </span>
        </Link>

        <nav aria-label="Navigasi utama" className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/cek-pesanan"
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap ${navClass('/cek-pesanan')}`}
          >
            <PackageSearch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Cek Pesanan</span>
          </Link>
          <Link
            href="/admin"
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap ${navClass('/admin')}`}
            aria-label="Panel Admin"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Admin</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
