import SellerClient from '@/components/SellerClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Dashboard Penjual | RAPUNEO',
  description: 'Kelola produk Roblox, stok kode digital, pesanan masuk, dan saldo toko RAPUNEO.',
};

export default function PenjualPage() {
  return <SellerClient />;
}
