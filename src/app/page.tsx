import CatalogClient, { type PublicCategory, type PublicProduct } from '@/components/CatalogClient';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import { getActivePaymentMode, getConfiguredProviderName, isPaymentSandboxMode } from '@/lib/payments';
import { computeRatingSummary, type ReviewSummary } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (!isSupabaseServerConfigured()) {
    return (
      <CatalogClient
        initialProducts={[]}
        initialCategories={[]}
        configured={false}
        storeOpen={true}
        paymentMode={getActivePaymentMode()}
        paymentProvider={getConfiguredProviderName()}
        isSandbox={isPaymentSandboxMode()}
        ratingMap={{}}
      />
    );
  }

  try {
    const supabase = getSupabaseAdminClient();
    const [{ data: products }, { data: settings }, { data: categories }, { data: reviewRows }] =
      await Promise.all([
        supabase.rpc('get_public_catalog'),
        supabase
          .from('store_settings')
          .select('store_open, payment_mode')
          .eq('id', 1)
          .maybeSingle(),
        supabase
          .from('categories')
          .select('slug, name, sort_order')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase.from('product_reviews').select('product_id, rating'),
      ]);

    const ratingsByProduct = new Map<string, number[]>();
    for (const rv of reviewRows || []) {
      const pid = String(rv.product_id || '');
      if (!pid) continue;
      const list = ratingsByProduct.get(pid) || [];
      list.push(Number(rv.rating));
      ratingsByProduct.set(pid, list);
    }

    const ratingMap: Record<string, ReviewSummary> = {};
    for (const [pid, list] of ratingsByProduct.entries()) {
      ratingMap[pid] = computeRatingSummary(list);
    }

    const effectiveMode =
      (settings?.payment_mode as 'auto_gateway' | 'manual_qris' | undefined) ||
      getActivePaymentMode();

    return (
      <CatalogClient
        initialProducts={Array.isArray(products) ? (products as PublicProduct[]) : []}
        initialCategories={Array.isArray(categories) ? (categories as PublicCategory[]) : []}
        configured={true}
        storeOpen={settings?.store_open ?? true}
        paymentMode={effectiveMode}
        paymentProvider={
          effectiveMode === 'manual_qris' ? 'manual' : getConfiguredProviderName()
        }
        isSandbox={effectiveMode === 'manual_qris' ? false : isPaymentSandboxMode()}
        ratingMap={ratingMap}
      />
    );
  } catch {
    return (
      <CatalogClient
        initialProducts={[]}
        initialCategories={[]}
        configured={false}
        storeOpen={true}
        paymentMode={getActivePaymentMode()}
        paymentProvider={getConfiguredProviderName()}
        isSandbox={isPaymentSandboxMode()}
        ratingMap={{}}
      />
    );
  }
}
