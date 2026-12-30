import OrderTrackerClient from '@/components/OrderTrackerClient';

export const dynamic = 'force-dynamic';

export default async function CheckOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; contact?: string }>;
}) {
  const params = await searchParams;
  return (
    <OrderTrackerClient
      initialOrderCode={(params.order || '').trim().toUpperCase()}
      initialContact={(params.contact || '').trim()}
    />
  );
}
