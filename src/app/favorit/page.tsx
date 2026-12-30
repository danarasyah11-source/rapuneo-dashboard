import FavoritesClient from '@/components/FavoritesClient';
import type { PublicProduct } from '@/components/CatalogClient';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function FavoritesPage() {
  let products: PublicProduct[] = [];
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseAdminClient();
      const { data } = await supabase.rpc('get_public_catalog');
      if (Array.isArray(data)) products = data as PublicProduct[];
    } catch {
      products = [];
    }
  }
  return <FavoritesClient products={products} />;
}
