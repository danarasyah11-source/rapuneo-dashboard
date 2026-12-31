import type { Metadata, Viewport } from 'next';
import { AppProvider } from '@/components/AppContext';
import AppShell from '@/components/AppShell';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://rapuneo.store'),
  title: 'RAPUNEO — Roblox Digital Goods Marketplace',
  description:
    'Beli voucher, kode digital, gamepass, item, dan Robux dengan alur checkout transparan, akun pembeli, webhook otomatis, serta fallback verifikasi manual.',
};

export const viewport: Viewport = {
  themeColor: '#090d16',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="font-sans antialiased">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
