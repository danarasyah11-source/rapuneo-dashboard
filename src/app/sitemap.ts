import type { MetadataRoute } from 'next';
import { LEGAL_META } from '@/lib/legal';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const baseEntries: MetadataRoute.Sitemap = [
    {
      url: `${LEGAL_META.siteUrl}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${LEGAL_META.siteUrl}/syarat-ketentuan`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${LEGAL_META.siteUrl}/kebijakan-privasi`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
    {
      url: `${LEGAL_META.siteUrl}/kebijakan-refund`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ];

  if (!isSupabaseServerConfigured()) {
    return baseEntries;
  }

  try {
    const supabase = getSupabaseAdminClient();
    const { data: products } = await supabase.rpc('get_public_catalog');
    if (!Array.isArray(products)) {
      return baseEntries;
    }

    const productEntries: MetadataRoute.Sitemap = products
      .filter((p): p is { slug: string } => typeof p?.slug === 'string' && p.slug.trim().length > 0)
      .map((p) => ({
        url: `${LEGAL_META.siteUrl}/produk/${encodeURIComponent(p.slug)}`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: 0.8,
      }));

    return [...baseEntries, ...productEntries];
  } catch {
    return baseEntries;
  }
}
