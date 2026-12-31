import type { MetadataRoute } from 'next';
import { LEGAL_META } from '@/lib/legal';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/produk/', '/syarat-ketentuan', '/kebijakan-privasi', '/kebijakan-refund'],
      disallow: ['/admin', '/akun', '/penjual', '/favorit', '/cek-pesanan', '/api/'],
    },
    sitemap: `${LEGAL_META.siteUrl}/sitemap.xml`,
    host: LEGAL_META.siteUrl,
  };
}
