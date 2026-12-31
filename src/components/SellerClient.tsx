'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  MessageSquare,
  Package,
  PackageCheck,
  Pencil,
  RefreshCw,
  Star,
  Store,
  Wallet,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { formatIDR, getOrderStatusMeta } from '@/lib/format';
import { canSellerMarkDelivered, formatRatingScore, type ReviewSummary } from '@/lib/reviews';
import OrderChatPanel from '@/components/OrderChatPanel';
import ImageUploadField from '@/components/ImageUploadField';
import ProductEditForm, { type ProductEditPatch } from '@/components/ProductEditForm';
import { StarDisplay } from '@/components/OrderReviewForm';

interface SellerProfileState {
  userId: string;
  shopName: string;
  shopSlug: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  rejectionReason: string;
}

interface SellerProduct {
  id: string;
  slug: string;
  name: string;
  description?: string;
  delivery_rules?: string;
  delivery_eta?: string;
  fulfillment_type: 'auto_stock' | 'manual_queue';
  price_idr: number;
  manual_stock: number;
  image_url?: string;
  is_active: boolean;
  categories?: { name?: string; slug?: string } | null;
  digitalCounts: { available: number; reserved: number; sold: number };
}

interface SellerOrder {
  id: string;
  order_code: string;
  product_name_snapshot: string;
  fulfillment_type_snapshot: 'auto_stock' | 'manual_queue';
  qty: number;
  unit_price_idr: number;
  total_idr: number;
  buyer_contact: string;
  roblox_username: string | null;
  unreadChatCount?: number;
  status: string;
  created_at: string;
  delivered_at?: string | null;
  auto_complete_at?: string | null;
  confirmed_by_buyer_at?: string | null;
  review?: {
    rating: number;
    comment: string;
    buyerDisplayName: string;
    createdAt: string;
  } | null;
}

interface WalletState {
  availableBalance: number;
  payoutPendingBalance: number;
}

function slugifyName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

export default function SellerClient() {
  const { accessToken, authLoading, showToast } = useApp();
  const [seller, setSeller] = useState<SellerProfileState | null>(null);
  const [wallet, setWallet] = useState<WalletState>({ availableBalance: 0, payoutPendingBalance: 0 });
  const [shopRating, setShopRating] = useState<ReviewSummary>({ avg: 0, count: 0 });
  const [products, setProducts] = useState<SellerProduct[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'products' | 'stock' | 'orders'>('products');
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Create product form
  const [prodName, setProdName] = useState('');
  const [prodSlug, setProdSlug] = useState('');
  const [prodCatName, setProdCatName] = useState('Robux & Gift Card');
  const [prodType, setProdType] = useState<'auto_stock' | 'manual_queue'>('auto_stock');
  const [prodPrice, setProdPrice] = useState('15000');
  const [prodManualStock, setProdManualStock] = useState('10');
  const [prodEta, setProdEta] = useState('Otomatis Instan');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [creatingProd, setCreatingProd] = useState(false);

  // Stock bulk add
  const [selectedProdId, setSelectedProdId] = useState('');
  const [stockLines, setStockLines] = useState('');
  const [addingStock, setAddingStock] = useState(false);

  const [completingOrderId, setCompletingOrderId] = useState<string | null>(null);
  const [openChatOrderId, setOpenChatOrderId] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  const loadSellerDashboard = useCallback(async (tok: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const headers = { Authorization: `Bearer ${tok}` };
      const [profRes, walletRes] = await Promise.all([
        fetch('/api/seller/profile', { headers }),
        fetch('/api/buyer/wallet', { headers }),
      ]);

      if (walletRes.ok) {
        const wj = (await walletRes.json()) as {
          availableBalance?: number;
          payoutPendingBalance?: number;
        };
        setWallet({
          availableBalance: Number(wj.availableBalance || 0),
          payoutPendingBalance: Number(wj.payoutPendingBalance || 0),
        });
      }

      if (!profRes.ok) {
        setSeller(null);
        setLoading(false);
        return;
      }

      const pj = (await profRes.json()) as { seller?: SellerProfileState | null };
      const currentSeller = pj.seller || null;
      setSeller(currentSeller);

      if (currentSeller?.status === 'approved') {
        const [prodRes, ordRes] = await Promise.all([
          fetch('/api/seller/products', { headers }),
          fetch('/api/seller/orders', { headers }),
        ]);

        if (prodRes.ok) {
          const prodJson = (await prodRes.json()) as { products?: SellerProduct[] };
          const list = prodJson.products || [];
          setProducts(list);
          const firstAuto = list.find((p) => p.fulfillment_type === 'auto_stock');
          setSelectedProdId((prev) => prev || (firstAuto ? firstAuto.id : ''));
        }
        if (ordRes.ok) {
          const ordJson = (await ordRes.json()) as {
            orders?: SellerOrder[];
            shopRating?: ReviewSummary;
          };
          setOrders(ordJson.orders || []);
          if (ordJson.shopRating) setShopRating(ordJson.shopRating);
        }
      }
    } catch {
      setErrorMsg('Gagal memuat data dashboard penjual.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!accessToken) {
      setSeller(null);
      setLoading(false);
      return;
    }
    loadSellerDashboard(accessToken);
  }, [accessToken, authLoading, loadSellerDashboard]);

  async function handleCreateProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;
    setNotice('');
    setErrorMsg('');

    const finalSlug = slugifyName(prodSlug || prodName);
    const finalCatSlug = slugifyName(prodCatName) || 'robux-gift';
    const priceIdr = Math.round(Number(prodPrice) || 0);
    const manualStock = Math.max(0, Math.round(Number(prodManualStock) || 0));

    if (!finalSlug || finalSlug.length < 2) {
      setErrorMsg('Slug produk minimal 2 karakter (huruf kecil, angka, tanda hubung).');
      return;
    }
    if (priceIdr < 1000) {
      setErrorMsg('Harga produk minimal Rp1.000.');
      return;
    }

    setCreatingProd(true);
    try {
      const res = await fetch('/api/seller/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          name: prodName.trim(),
          slug: finalSlug,
          categorySlug: finalCatSlug,
          categoryName: prodCatName.trim() || 'Robux & Gift Card',
          fulfillmentType: prodType,
          requiresRobloxUsername: prodType === 'manual_queue',
          priceIdr,
          manualStock: prodType === 'manual_queue' ? manualStock : 0,
          deliveryEta: prodEta.trim() || (prodType === 'auto_stock' ? 'Otomatis Instan' : '5 - 30 Menit'),
          description: prodDesc.trim(),
          imageUrl: prodImageUrl,
        }),
      });
      const j = (await res.json()) as { error?: string; product?: { name: string } };
      if (!res.ok) {
        setErrorMsg(j.error || 'Gagal menambah produk.');
        return;
      }
      setProdName('');
      setProdSlug('');
      setProdDesc('');
      setProdImageUrl('');
      setNotice(`Produk "${j.product?.name || finalSlug}" berhasil ditambahkan.`);
      showToast('Produk ditambahkan ke toko');
      await loadSellerDashboard(accessToken);
    } finally {
      setCreatingProd(false);
    }
  }

  async function handleUpdateProductImage(productId: string, nextImageUrl: string) {
    if (!accessToken) return;
    setNotice('');
    setErrorMsg('');
    const res = await fetch('/api/seller/products', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: productId, imageUrl: nextImageUrl }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(j.error || 'Gagal menyimpan foto produk.');
      return;
    }
    setNotice(nextImageUrl ? 'Foto produk diperbarui.' : 'Foto produk dihapus.');
    showToast(nextImageUrl ? 'Foto produk tersimpan' : 'Foto produk dihapus');
    await loadSellerDashboard(accessToken);
  }

  async function handleSaveProductEdit(productId: string, patch: ProductEditPatch): Promise<string | null> {
    if (!accessToken) return 'Sesi tidak aktif. Masuk ulang terlebih dahulu.';
    setNotice('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/seller/products', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id: productId, ...patch }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) {
        return j.error || 'Gagal menyimpan perubahan produk.';
      }
      setNotice('Detail produk berhasil diperbarui.');
      showToast('Produk diperbarui');
      await loadSellerDashboard(accessToken);
      return null;
    } catch {
      return 'Koneksi bermasalah saat menyimpan perubahan produk.';
    }
  }

  async function handleToggleProduct(productId: string, nextActive: boolean) {
    if (!accessToken) return;
    setNotice('');
    setErrorMsg('');
    const res = await fetch('/api/seller/products', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: productId, isActive: nextActive }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(j.error || 'Gagal mengubah status produk.');
      return;
    }
    setNotice(nextActive ? 'Produk diaktifkan.' : 'Produk dinonaktifkan.');
    await loadSellerDashboard(accessToken);
  }

  async function handleBulkAddStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || !selectedProdId) return;
    setNotice('');
    setErrorMsg('');
    setAddingStock(true);
    try {
      const res = await fetch('/api/seller/digital-items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ productId: selectedProdId, lines: stockLines }),
      });
      const j = (await res.json()) as { added?: number; error?: string };
      if (!res.ok) {
        setErrorMsg(j.error || 'Gagal menambah stok kode.');
        return;
      }
      setStockLines('');
      setNotice(`${j.added || 0} kode digital baru ditambahkan.`);
      showToast(`${j.added || 0} stok kode ditambahkan`);
      await loadSellerDashboard(accessToken);
    } finally {
      setAddingStock(false);
    }
  }

  async function handleCompleteOrder(orderId: string) {
    if (!accessToken) return;
    setNotice('');
    setErrorMsg('');
    setCompletingOrderId(orderId);
    try {
      const res = await fetch('/api/seller/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ orderId, action: 'mark_delivered' }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(j.error || 'Gagal memperbarui status pengiriman.');
        return;
      }
      setNotice('Pesanan ditandai sudah dikirim. Menunggu konfirmasi diterima dari pembeli.');
      showToast('Pesanan dikirim — tunggu konfirmasi pembeli');
      await loadSellerDashboard(accessToken);
    } finally {
      setCompletingOrderId(null);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="glass-card rounded-2xl p-6 text-center text-sm text-slate-400">
        Memuat dashboard penjual...
      </div>
    );
  }

  if (!accessToken) {
    return (
      <div className="max-w-md mx-auto glass-card rounded-3xl p-6 border border-slate-800 text-center space-y-3">
        <Store className="w-8 h-8 text-emerald-400 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-extrabold text-white">Dashboard Penjual RAPUNEO</h1>
        <p className="text-xs sm:text-sm text-slate-300">
          Masuk dengan akun RAPUNEO kamu dulu untuk mengakses atau membuka toko.
        </p>
        <Link
          href="/akun"
          className="inline-flex min-h-[46px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold items-center justify-center"
        >
          Masuk / Daftar Akun
        </Link>
      </div>
    );
  }

  if (!seller || seller.status !== 'approved') {
    const statusText = !seller
      ? 'Kamu belum mengajukan pembukaan toko.'
      : seller.status === 'pending'
        ? `Pengajuan toko "${seller.shopName}" sedang ditinjau Admin.`
        : seller.status === 'rejected'
          ? `Pengajuan toko "${seller.shopName}" ditolak. ${seller.rejectionReason || 'Perbaiki data dan ajukan ulang.'}`
          : `Toko "${seller.shopName}" sedang disuspend oleh Admin. ${seller.rejectionReason || ''}`;

    return (
      <div className="max-w-md mx-auto glass-card rounded-3xl p-6 border border-slate-800 text-center space-y-3">
        <Store className="w-8 h-8 text-amber-400 mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-extrabold text-white">Toko Belum Aktif</h1>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{statusText}</p>
        <Link
          href="/akun"
          className="inline-flex min-h-[46px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold items-center justify-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Kembali ke Halaman Akun</span>
        </Link>
      </div>
    );
  }

  const autoProducts = products.filter((p) => p.fulfillment_type === 'auto_stock');

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="glass-card rounded-3xl p-5 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-extrabold text-white truncate">{seller.shopName}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              Toko Aktif
            </span>
            {shopRating.count > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/35 inline-flex items-center gap-1 tabular-nums">
                <Star className="w-3 h-3 text-amber-400 fill-amber-400" aria-hidden="true" />
                <span>
                  {formatRatingScore(shopRating.avg)} ({shopRating.count} ulasan)
                </span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate">/{seller.shopSlug}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadSellerDashboard(accessToken)}
            className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <Link
            href="/akun"
            className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center"
          >
            Akun
          </Link>
        </div>
      </div>

      {/* Saldo Toko */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="glass-card rounded-2xl p-4 border border-slate-800 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5 text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold">Saldo Siap Ditarik</p>
            <p className="text-lg font-extrabold text-emerald-400 tabular-nums">
              {formatIDR(wallet.availableBalance)}
            </p>
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4 border border-slate-800 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5 text-amber-300" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold">Sedang Diproses</p>
            <p className="text-lg font-extrabold text-amber-300 tabular-nums">
              {formatIDR(wallet.payoutPendingBalance)}
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(() => {
          const needFulfill = orders.filter((o) =>
            ['paid_pending_admin', 'paid_needs_review'].includes(o.status)
          ).length;
          return [
            { key: 'products', label: `Produk Saya (${products.length})`, icon: Package },
            { key: 'stock', label: `Stok Kode (${autoProducts.length})`, icon: KeyRound },
            {
              key: 'orders',
              label:
                needFulfill > 0
                  ? `Pesanan Masuk (${needFulfill} perlu kirim)`
                  : `Pesanan Masuk (${orders.length})`,
              icon: PackageCheck,
            },
          ];
        })().map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as typeof tab)}
            className={`min-h-[42px] px-4 rounded-full text-xs font-bold border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              tab === key
                ? 'bg-indigo-600 text-white border-indigo-400/60'
                : 'bg-slate-900 text-slate-300 border-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'products' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateProduct} className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3.5">
            <h2 className="text-sm font-extrabold text-white">Tambah Produk Baru ke Toko</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="seller-prod-name" className="block text-xs font-bold text-slate-300">
                  Nama Produk <span className="text-rose-400">*</span>
                </label>
                <input
                  id="seller-prod-name"
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Contoh: Gift Card Roblox 100"
                  className="field-input"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="seller-prod-slug" className="block text-xs font-bold text-slate-300">
                  Slug URL (opsional)
                </label>
                <input
                  id="seller-prod-slug"
                  type="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={prodSlug}
                  onChange={(e) => setProdSlug(e.target.value)}
                  placeholder={slugifyName(prodName) || 'otomatis-dari-nama'}
                  className="field-input"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="seller-prod-cat" className="block text-xs font-bold text-slate-300">
                  Kategori
                </label>
                <input
                  id="seller-prod-cat"
                  type="text"
                  required
                  value={prodCatName}
                  onChange={(e) => setProdCatName(e.target.value)}
                  className="field-input"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="seller-prod-price" className="block text-xs font-bold text-slate-300">
                  Harga (IDR) <span className="text-rose-400">*</span>
                </label>
                <input
                  id="seller-prod-price"
                  type="number"
                  min={1000}
                  required
                  inputMode="numeric"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-300">Cara Pengiriman</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-700 bg-slate-900/70 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="sellerProdType"
                    value="auto_stock"
                    checked={prodType === 'auto_stock'}
                    onChange={() => {
                      setProdType('auto_stock');
                      setProdEta('Otomatis Instan');
                    }}
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <strong className="block text-white">Kirim Otomatis (Kode)</strong>
                    <span className="text-slate-400">Kode dibuka otomatis setelah pembayaran lunas.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-700 bg-slate-900/70 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="sellerProdType"
                    value="manual_queue"
                    checked={prodType === 'manual_queue'}
                    onChange={() => {
                      setProdType('manual_queue');
                      setProdEta('5 - 30 Menit');
                    }}
                    className="mt-0.5 accent-indigo-500"
                  />
                  <span>
                    <strong className="block text-white">Proses Manual (Trade/Top-Up)</strong>
                    <span className="text-slate-400">Wajib username Roblox pembeli.</span>
                  </span>
                </label>
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {prodType === 'manual_queue' && (
                <div className="space-y-1">
                  <label htmlFor="seller-prod-stock" className="block text-xs font-bold text-slate-300">
                    Stok Awal
                  </label>
                  <input
                    id="seller-prod-stock"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={prodManualStock}
                    onChange={(e) => setProdManualStock(e.target.value)}
                    className="field-input"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="seller-prod-eta" className="block text-xs font-bold text-slate-300">
                  Estimasi Pengiriman
                </label>
                <input
                  id="seller-prod-eta"
                  type="text"
                  value={prodEta}
                  onChange={(e) => setProdEta(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="seller-prod-desc" className="block text-xs font-bold text-slate-300">
                Deskripsi Singkat
              </label>
              <textarea
                id="seller-prod-desc"
                rows={2}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder="Isi paket atau syarat pengiriman..."
                className="field-input"
              />
            </div>

            {accessToken && (
              <ImageUploadField
                label="Foto Produk (opsional)"
                folder="products"
                shape="banner"
                value={prodImageUrl}
                accessToken={accessToken}
                onChange={setProdImageUrl}
              />
            )}

            <button
              type="submit"
              disabled={creatingProd}
              className="min-h-[46px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              {creatingProd ? 'Menyimpan...' : 'Simpan Produk'}
            </button>
          </form>

          <div className="space-y-2.5">
            {products.length === 0 ? (
              <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
                Belum ada produk di tokomu. Tambahkan produk pertama di atas.
              </div>
            ) : (
              products.map((p) => (
                <article
                  key={p.id}
                  className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="w-16 h-12 rounded-xl object-cover border border-slate-700 bg-slate-900 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-12 rounded-xl border border-dashed border-slate-700 bg-slate-900/70 flex items-center justify-center text-[10px] text-slate-500 shrink-0">
                          No foto
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-extrabold text-white truncate">{p.name}</p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              p.is_active
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {p.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {formatIDR(p.price_idr)} •{' '}
                          {p.fulfillment_type === 'auto_stock'
                            ? `Ready: ${p.digitalCounts.available} (Terjual: ${p.digitalCounts.sold})`
                            : `Stok manual: ${p.manual_stock}`}
                        </p>
                        {(!p.description?.trim() || !p.delivery_rules?.trim()) && (
                          <p className="text-[11px] text-amber-300">
                            {!p.description?.trim() && !p.delivery_rules?.trim()
                              ? 'Deskripsi & cara kirim belum diisi'
                              : !p.description?.trim()
                                ? 'Deskripsi belum diisi'
                                : 'Cara kirim belum diisi'}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingProductId((prev) => (prev === p.id ? null : p.id))
                        }
                        className="min-h-[40px] px-3 rounded-xl text-xs font-bold border bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border-indigo-400/40 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{editingProductId === p.id ? 'Tutup Edit' : 'Edit Detail'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleProduct(p.id, !p.is_active)}
                        className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
                          p.is_active
                            ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
                            : 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        {p.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </div>
                  {editingProductId === p.id && (
                    <ProductEditForm
                      product={p}
                      minPrice={1000}
                      onSave={(patch) => handleSaveProductEdit(p.id, patch)}
                      onCancel={() => setEditingProductId(null)}
                    />
                  )}
                  {accessToken && (
                    <div className="pt-2 border-t border-slate-800/70">
                      <ImageUploadField
                        label="Foto Produk"
                        folder="products"
                        shape="banner"
                        compact
                        value={p.image_url || ''}
                        accessToken={accessToken}
                        onChange={(url) => handleUpdateProductImage(p.id, url)}
                      />
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'stock' && (
        autoProducts.length === 0 ? (
          <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800 space-y-2">
            <p>Belum ada produk bertipe Kirim Otomatis di tokomu.</p>
            <button
              type="button"
              onClick={() => setTab('products')}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              Tambah di Tab Produk Saya
            </button>
          </div>
        ) : (
          <form onSubmit={handleBulkAddStock} className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
            <div className="space-y-1">
              <label htmlFor="seller-stock-product" className="block text-xs font-bold text-slate-300">
                Pilih Produk Kirim Otomatis
              </label>
              <select
                id="seller-stock-product"
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="field-input"
              >
                {autoProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (ready: {p.digitalCounts.available}, terjual: {p.digitalCounts.sold})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="seller-stock-lines" className="block text-xs font-bold text-slate-300">
                Kode Digital (1 baris = 1 stok)
              </label>
              <textarea
                id="seller-stock-lines"
                rows={5}
                required
                value={stockLines}
                onChange={(e) => setStockLines(e.target.value)}
                placeholder={'RBX-CODE-0001\nRBX-CODE-0002'}
                className="field-input font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={addingStock}
              className="min-h-[46px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              {addingStock ? 'Menyimpan...' : 'Tambahkan Stok Kode'}
            </button>
          </form>
        )
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
              Belum ada pesanan masuk ke tokomu.
            </div>
          ) : (
            orders.map((o) => {
              const meta = getOrderStatusMeta(o.status);
              const canMarkSent = canSellerMarkDelivered(o.status, o.fulfillment_type_snapshot);

              return (
                <article key={o.id} className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-white">#{o.order_code}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {o.product_name_snapshot} ({o.qty}x) • {formatIDR(o.total_idr)}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Kontak: <strong>{o.buyer_contact}</strong>
                    {o.roblox_username ? ` • Roblox: ${o.roblox_username}` : ''}
                  </p>
                  {o.status === 'delivered' && (
                    <p className="text-[11px] text-sky-200 bg-sky-500/10 border border-sky-400/30 rounded-xl px-3 py-2">
                      Pesanan sudah ditandai dikirim — menunggu pembeli menekan <strong>Pesanan Diterima</strong>.
                      {o.auto_complete_at
                        ? ` (Batas konfirmasi: ${new Date(o.auto_complete_at).toLocaleString('id-ID')})`
                        : ''}
                    </p>
                  )}
                  {o.review && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-200">
                          Rating dari {o.review.buyerDisplayName}
                        </span>
                        <StarDisplay rating={o.review.rating} size="xs" />
                      </div>
                      {o.review.comment && (
                        <p className="text-xs text-slate-200 leading-relaxed">{o.review.comment}</p>
                      )}
                    </div>
                  )}
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {canMarkSent && (
                      <button
                        type="button"
                        disabled={completingOrderId === o.id}
                        onClick={() => handleCompleteOrder(o.id)}
                        className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                      >
                        {completingOrderId === o.id ? 'Menyimpan...' : 'Tandai Sudah Dikirim'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpenChatOrderId((prev) => (prev === o.id ? null : o.id))}
                      className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-400/35 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{openChatOrderId === o.id ? 'Tutup Chat' : 'Chat Pembeli'}</span>
                      {(o.unreadChatCount || 0) > 0 && openChatOrderId !== o.id && (
                        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none">
                          {o.unreadChatCount} baru
                        </span>
                      )}
                    </button>
                  </div>
                  {openChatOrderId === o.id && accessToken && (
                    <div className="pt-2">
                      <OrderChatPanel
                        orderId={o.id}
                        orderCode={o.order_code}
                        accessToken={accessToken}
                        viewerMode="seller"
                        onRead={() =>
                          setOrders((prev) =>
                            prev.map((row) =>
                              row.id === o.id ? { ...row, unreadChatCount: 0 } : row
                            )
                          )
                        }
                      />
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
