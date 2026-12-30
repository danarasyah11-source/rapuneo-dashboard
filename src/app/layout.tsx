import type { Metadata, Viewport } from 'next';
import Navbar from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'RAPUNEO — Roblox Digital Goods Marketplace',
  description:
    'Beli voucher, kode digital, item, dan Robux dengan alur checkout transparan, webhook otomatis, serta fallback verifikasi manual.',
};

export const viewport: Viewport = {
  themeColor: '#090d16',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased flex flex-col min-h-dvh">
        <Navbar />
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-5 sm:px-6 sm:py-7">
          {children}
        </main>
        <footer className="border-t border-slate-800/80 bg-slate-950/60 mt-10">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
            <div className="font-semibold text-slate-200">
              RAPUNEO <span className="text-slate-500 font-normal">• rapuneo.store</span>
            </div>
            <p className="text-center sm:text-right text-slate-500">
              Marketplace Roblox Digital Goods — Tidak berafiliasi resmi dengan Roblox Corporation.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
