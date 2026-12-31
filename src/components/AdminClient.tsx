'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  MessageSquare,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { getOrderStatusMeta } from '@/lib/format';
import OrderChatPanel from '@/components/OrderChatPanel';
import ImageUploadField from '@/components/ImageUploadField';
import ProductEditForm, { type ProductEditPatch } from '@/components/ProductEditForm';

interface AdminOrderChatThread {
  orderId: string;
  orderCode: string;
  productName: string;
  shopName: string;
  buyerName: string;
  buyerContact: string;
  robloxUsername: string | null;
  status: string;
  totalIdr: number;
  unreadCount: number;
  messageCount: number;
  lastMessage: string;
  lastSenderRole: 'buyer' | 'seller' | 'admin';
  lastMessageAt: string;
}

interface AdminSellerRow {
  userId: string;
  ownerName: string;
  shopName: string;
  shopSlug: string;
  description: string;
  waNumber: string;
  robloxUsername: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  rejectionReason: string;
  productCount: number;
  approvedAt: string | null;
  createdAt: string;
}

interface SystemWalletRow {
  id: string;
  walletType: string;
  currency: string;
  balance: number;
  allowNegative: boolean;
  version: number;
  updatedAt: string;
}

interface AdminMessageThread {
  userId: string;
  displayName: string;
  robloxUsername: string;
  unreadCount: number;
  lastMessageAt: string;
  messages: Array<{
    id: string;
    senderRole: 'buyer' | 'admin';
    message: string;
    isReadByAdmin: boolean;
    createdAt: string;
  }>;
}

interface AdminOrder {
  id: string;
  order_code: string;
  product_name_snapshot: string;
  fulfillment_type_snapshot: 'auto_stock' | 'manual_queue';
  qty: number;
  total_idr: number;
  buyer_contact: string;
  roblox_username: string | null;
  payment_mode: string;
  payment_provider: string;
  status: string;
  created_at: string;
}

interface AdminLog {
  id: string;
  order_code: string | null;
  event_type: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  created_at: string;
}

interface AdminProduct {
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

function slugifyName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
}

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export default function AdminClient() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'orders' | 'sellers' | 'order_chats' | 'messages' | 'products' | 'logs' | 'stock' | 'settings'>('orders');

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [sellers, setSellers] = useState<AdminSellerRow[]>([]);
  const [platformFeeBps, setPlatformFeeBps] = useState(500);
  const [systemWallets, setSystemWallets] = useState<SystemWalletRow[]>([]);
  const [sellerReasons, setSellerReasons] = useState<Record<string, string>>({});
  const [updatingSellerId, setUpdatingSellerId] = useState<string | null>(null);
  const [orderChats, setOrderChats] = useState<AdminOrderChatThread[]>([]);
  const [unreadOrderChatTotal, setUnreadOrderChatTotal] = useState(0);
  const [orderChatFilter, setOrderChatFilter] = useState<'all' | 'unread'>('all');
  const [openMonitorOrderId, setOpenMonitorOrderId] = useState<string | null>(null);
  const [threads, setThreads] = useState<AdminMessageThread[]>([]);
  const [unreadMsgTotal, setUnreadMsgTotal] = useState(0);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyFor, setSendingReplyFor] = useState<string | null>(null);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [storeOpen, setStoreOpen] = useState(true);
  const [paymentMode, setPaymentMode] = useState<'auto_gateway' | 'manual_qris'>('auto_gateway');
  const [waNumber, setWaNumber] = useState('6281234567890');
  const [qrisUrl, setQrisUrl] = useState('/qris.png');

  const [selectedProdId, setSelectedProdId] = useState('');
  const [stockLines, setStockLines] = useState('');
  const [loadingData, setLoadingData] = useState(false);

  // Add Product form state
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
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  const supabase = getSupabaseBrowserClient();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.access_token) {
        setToken(data.session.access_token);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token || null);
    });
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  async function loadAll(accessToken: string) {
    setLoadingData(true);
    setAuthError('');
    try {
      const headers = { Authorization: `Bearer ${accessToken}` };
      const [ordRes, selRes, walRes, ochatRes, msgRes, logRes, prodRes, setRes] = await Promise.all([
        fetch('/api/admin/orders', { headers }),
        fetch('/api/admin/sellers', { headers }),
        fetch('/api/admin/wallet', { headers }),
        fetch('/api/admin/order-chats', { headers }),
        fetch('/api/admin/messages', { headers }),
        fetch('/api/admin/fulfillment-logs', { headers }),
        fetch('/api/admin/products', { headers }),
        fetch('/api/admin/settings', { headers }),
      ]);

      if (ordRes.status === 401) {
        setAuthError('Akun ini belum terdaftar di tabel admin_users Supabase.');
        setLoadingData(false);
        return;
      }

      const ordJson = (await ordRes.json()) as { orders?: AdminOrder[] };
      const selJson = selRes.ok
        ? ((await selRes.json()) as { sellers?: AdminSellerRow[]; platformFeeBps?: number })
        : { sellers: [], platformFeeBps: 500 };
      const walJson = walRes.ok
        ? ((await walRes.json()) as { systemWallets?: SystemWalletRow[] })
        : { systemWallets: [] };
      const ochatJson = ochatRes.ok
        ? ((await ochatRes.json()) as { threads?: AdminOrderChatThread[]; unreadTotal?: number })
        : { threads: [], unreadTotal: 0 };
      const msgJson = msgRes.ok
        ? ((await msgRes.json()) as { threads?: AdminMessageThread[]; unreadTotal?: number })
        : { threads: [], unreadTotal: 0 };
      const logJson = (await logRes.json()) as { logs?: AdminLog[] };
      const prodJson = (await prodRes.json()) as { products?: AdminProduct[] };
      const setJson = (await setRes.json()) as {
        settings?: {
          store_open?: boolean;
          payment_mode?: 'auto_gateway' | 'manual_qris';
          wa_number?: string;
          qris_url?: string;
        };
      };

      setOrders(ordJson.orders || []);
      setSellers(selJson.sellers || []);
      setPlatformFeeBps(Number(selJson.platformFeeBps ?? 500));
      setSystemWallets(walJson.systemWallets || []);
      setOrderChats(ochatJson.threads || []);
      setUnreadOrderChatTotal(ochatJson.unreadTotal || 0);
      setThreads(msgJson.threads || []);
      setUnreadMsgTotal(msgJson.unreadTotal || 0);
      setLogs(logJson.logs || []);
      const prods = prodJson.products || [];
      setProducts(prods);
      const autoProd = prods.find((p) => p.fulfillment_type === 'auto_stock');
      setSelectedProdId((prev) => prev || (autoProd ? autoProd.id : ''));
      if (setJson.settings) {
        setStoreOpen(setJson.settings.store_open ?? true);
        setPaymentMode(setJson.settings.payment_mode || 'auto_gateway');
        setWaNumber(setJson.settings.wa_number || '6281234567890');
        setQrisUrl(setJson.settings.qris_url || '/qris.png');
      }
    } catch {
      setAuthError('Gagal memuat data admin.');
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadAll(token);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) {
      setAuthError('Supabase belum dikonfigurasi di environment ini.');
      return;
    }
    setAuthError('');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session?.access_token) {
      setAuthError('Login gagal. Cek email/password akun admin Supabase.');
      return;
    }
    setToken(data.session.access_token);
  }

  async function handleOrderAction(
    orderId: string,
    action: 'verify_manual_payment' | 'complete_manual_queue' | 'cancel_order'
  ) {
    if (!token) return;
    setNotice('');
    const res = await fetch('/api/admin/orders/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderId, action }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice(json.error || 'Aksi gagal.');
      return;
    }
    setNotice('Status pesanan berhasil diperbarui.');
    await loadAll(token);
  }

  async function handleBulkAddStock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || !selectedProdId) return;
    setNotice('');
    const res = await fetch('/api/admin/digital-items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ productId: selectedProdId, lines: stockLines }),
    });
    const json = (await res.json()) as { added?: number; error?: string };
    if (!res.ok) {
      setNotice(json.error || 'Gagal menambah stok kode.');
      return;
    }
    setStockLines('');
    setNotice(`${json.added || 0} kode digital baru ditambahkan.`);
    await loadAll(token);
  }

  async function handleSaveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setNotice('');
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ storeOpen, paymentMode, waNumber, qrisUrl }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice(json.error || 'Gagal menyimpan pengaturan.');
      return;
    }
    setNotice('Pengaturan toko & mode pembayaran tersimpan.');
  }

  async function handleCreateProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    setNotice('');
    setAuthError('');
    const finalSlug = slugifyName(prodSlug || prodName);
    const finalCatSlug = slugifyName(prodCatName) || 'robux-gift';
    const priceIdr = Math.max(0, Math.round(Number(prodPrice) || 0));
    const manualStock = Math.max(0, Math.round(Number(prodManualStock) || 0));

    if (!finalSlug) {
      setAuthError('Slug produk tidak valid. Gunakan huruf kecil, angka, dan tanda hubung.');
      return;
    }

    setCreatingProd(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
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
      const json = (await res.json()) as { error?: string; product?: { name: string } };
      if (!res.ok) {
        setAuthError(json.error || 'Gagal menambahkan produk.');
        return;
      }
      setProdName('');
      setProdSlug('');
      setProdDesc('');
      setProdImageUrl('');
      setNotice(`Produk "${json.product?.name || finalSlug}" berhasil ditambahkan.`);
      await loadAll(token);
    } finally {
      setCreatingProd(false);
    }
  }

  async function handlePatchProduct(
    productId: string,
    patch: {
      name?: string;
      isActive?: boolean;
      priceIdr?: number;
      manualStock?: number;
      deliveryEta?: string;
      description?: string;
      deliveryRules?: string;
      imageUrl?: string;
    }
  ): Promise<string | null> {
    if (!token) return 'Sesi admin tidak aktif.';
    setNotice('');
    setAuthError('');
    try {
      const res = await fetch('/api/admin/products', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: productId, ...patch }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = json.error || 'Gagal memperbarui produk.';
        setAuthError(msg);
        return msg;
      }
      setNotice('Produk berhasil diperbarui.');
      await loadAll(token);
      return null;
    } catch {
      const msg = 'Koneksi bermasalah saat memperbarui produk.';
      setAuthError(msg);
      return msg;
    }
  }

  async function handleReplyMessage(e: FormEvent<HTMLFormElement>, userId: string) {
    e.preventDefault();
    if (!token) return;
    const text = (replyDrafts[userId] || '').trim();
    if (!text) return;
    setSendingReplyFor(userId);
    setNotice('');
    setAuthError('');
    try {
      const res = await fetch('/api/admin/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId, message: text }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAuthError(json.error || 'Gagal mengirim balasan.');
        return;
      }
      setReplyDrafts((prev) => ({ ...prev, [userId]: '' }));
      setNotice('Balasan berhasil dikirim ke pembeli.');
      await loadAll(token);
    } finally {
      setSendingReplyFor(null);
    }
  }

  async function handleSellerAction(
    userId: string,
    action: 'approve' | 'reject' | 'suspend'
  ) {
    if (!token) return;
    setUpdatingSellerId(userId);
    setNotice('');
    setAuthError('');
    try {
      const res = await fetch('/api/admin/sellers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId,
          action,
          reason: (sellerReasons[userId] || '').trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAuthError(json.error || 'Gagal memperbarui status penjual.');
        return;
      }
      setSellerReasons((prev) => ({ ...prev, [userId]: '' }));
      setNotice(
        action === 'approve'
          ? 'Toko penjual disetujui & dompet saldo siap digunakan.'
          : action === 'reject'
            ? 'Pengajuan toko ditolak & notifikasi dikirim.'
            : 'Toko disuspend sementara.'
      );
      await loadAll(token);
    } finally {
      setUpdatingSellerId(null);
    }
  }

  if (!supabase) {
    return (
      <div className="glass-card rounded-3xl p-6 max-w-lg mx-auto space-y-2">
        <h1 className="text-lg font-extrabold text-white">Panel Admin — Supabase Belum Aktif</h1>
        <p className="text-sm text-slate-400">
          Tambahkan <code>NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, dan{' '}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> di Vercel Dashboard untuk mengaktifkan panel admin.
        </p>
      </div>
    );
  }

  if (!token) {
    return (
      <form
        onSubmit={handleLogin}
        className="glass-card rounded-3xl p-6 max-w-md mx-auto space-y-4 border border-slate-800"
      >
        <div className="flex items-center gap-2 text-indigo-300">
          <ShieldCheck className="w-5 h-5" />
          <h1 className="text-lg font-extrabold text-white">Login Admin RAPUNEO</h1>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="admin-email" className="block text-xs font-bold text-slate-300">
            Email Admin
          </label>
          <input
            id="admin-email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field-input"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="admin-password" className="block text-xs font-bold text-slate-300">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field-input"
          />
        </div>
        {authError && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2.5">
            {authError}
          </p>
        )}
        <button
          type="submit"
          className="w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold"
        >
          Masuk Panel Admin
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold text-white">Panel Admin Marketplace</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadAll(token)}
            className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="min-h-[40px] px-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {authError && (
        <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{authError}</span>
        </div>
      )}

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {[
          {
            key: 'orders',
            label: (() => {
              const needFulfill = orders.filter((o) =>
                ['paid_pending_admin', 'paid_needs_review'].includes(o.status)
              ).length;
              return needFulfill > 0
                ? `Pesanan (${needFulfill} perlu kirim)`
                : `Pesanan (${orders.length})`;
            })(),
          },
          {
            key: 'sellers',
            label: (() => {
              const pendingCount = sellers.filter((s) => s.status === 'pending').length;
              return pendingCount > 0 ? `Penjual (${pendingCount} baru)` : `Penjual (${sellers.length})`;
            })(),
          },
          {
            key: 'order_chats',
            label:
              unreadOrderChatTotal > 0
                ? `Pantau Chat (${unreadOrderChatTotal} baru)`
                : `Pantau Chat (${orderChats.length})`,
          },
          {
            key: 'messages',
            label: unreadMsgTotal > 0 ? `Pesan CS (${unreadMsgTotal} baru)` : `Pesan CS (${threads.length})`,
          },
          { key: 'products', label: `Produk (${products.length})` },
          { key: 'stock', label: 'Stok Kode' },
          { key: 'logs', label: `Log Insiden (${logs.length})` },
          { key: 'settings', label: 'Pengaturan' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as typeof tab)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold border whitespace-nowrap ${
              tab === item.key
                ? 'bg-indigo-600 text-white border-indigo-400/60'
                : 'bg-slate-900 text-slate-300 border-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'sellers' && (
        <div className="space-y-4">
          {/* Ringkasan Dompet Sistem & Fee Platform */}
          <section className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Dompet Sistem &amp; Fee Platform</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 tabular-nums">
                Fee Default: {(platformFeeBps / 100).toFixed(1)}% ({platformFeeBps} bps)
              </span>
            </div>
            {systemWallets.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada data dompet sistem.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {systemWallets.map((w) => {
                  const label =
                    w.walletType === 'PLATFORM_ESCROW'
                      ? 'Dana Escrow Tertahan'
                      : w.walletType === 'PLATFORM_FEE'
                        ? 'Pendapatan Fee'
                        : w.walletType === 'EXTERNAL_PAYIN'
                          ? 'Kliring Uang Masuk'
                          : w.walletType === 'EXTERNAL_PAYOUT'
                            ? 'Kliring Uang Keluar'
                            : w.walletType;
                  return (
                    <div
                      key={w.id}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1"
                    >
                      <div className="text-[11px] font-semibold text-slate-400">{label}</div>
                      <div
                        className={`text-sm font-extrabold tabular-nums ${
                          w.walletType === 'PLATFORM_FEE'
                            ? 'text-emerald-400'
                            : w.walletType === 'PLATFORM_ESCROW'
                              ? 'text-amber-300'
                              : 'text-slate-200'
                        }`}
                      >
                        {formatIdr(w.balance)}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">{w.walletType}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Daftar Toko / Pengajuan Penjual */}
          <section className="space-y-3">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Store className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <span>Review Pengajuan &amp; Toko Penjual ({sellers.length})</span>
            </h2>
            {sellers.length === 0 ? (
              <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
                Belum ada pengajuan toko penjual.
              </div>
            ) : (
              sellers.map((s) => (
                <article
                  key={s.userId}
                  className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-extrabold text-white truncate">{s.shopName}</p>
                      <p className="text-xs text-slate-400 truncate">
                        /{s.shopSlug} • Pemilik: {s.ownerName} • Produk: {s.productCount}
                      </p>
                      <p className="text-xs text-slate-300">
                        WA: <strong>{s.waNumber}</strong>
                        {s.robloxUsername ? ` • Roblox: ${s.robloxUsername}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                        s.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : s.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      }`}
                    >
                      {s.status === 'approved'
                        ? 'Aktif'
                        : s.status === 'pending'
                          ? 'Menunggu Review'
                          : s.status === 'rejected'
                            ? 'Ditolak'
                            : 'Disuspend'}
                    </span>
                  </div>

                  {s.description && (
                    <p className="text-xs text-slate-300 bg-slate-950/60 border border-slate-800 rounded-xl p-2.5">
                      {s.description}
                    </p>
                  )}

                  {s.rejectionReason && s.status !== 'approved' && (
                    <p className="text-xs text-rose-200 bg-rose-950/40 border border-rose-500/30 rounded-xl p-2.5">
                      Catatan: {s.rejectionReason}
                    </p>
                  )}

                  <div className="space-y-2 pt-1">
                    <label htmlFor={`seller-reason-${s.userId}`} className="sr-only">
                      Alasan penolakan atau suspend untuk {s.shopName}
                    </label>
                    <input
                      id={`seller-reason-${s.userId}`}
                      type="text"
                      value={sellerReasons[s.userId] || ''}
                      onChange={(e) =>
                        setSellerReasons((prev) => ({ ...prev, [s.userId]: e.target.value }))
                      }
                      placeholder="Alasan (opsional untuk Tolak / Suspend)..."
                      className="field-input !min-h-[42px] text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      {s.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={updatingSellerId === s.userId}
                          onClick={() => handleSellerAction(s.userId, 'approve')}
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          Setujui Toko
                        </button>
                      )}
                      {s.status === 'pending' && (
                        <button
                          type="button"
                          disabled={updatingSellerId === s.userId}
                          onClick={() => handleSellerAction(s.userId, 'reject')}
                          className="min-h-[40px] px-4 rounded-xl bg-rose-600/80 hover:bg-rose-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          Tolak
                        </button>
                      )}
                      {s.status === 'approved' && (
                        <button
                          type="button"
                          disabled={updatingSellerId === s.userId}
                          onClick={() => handleSellerAction(s.userId, 'suspend')}
                          className="min-h-[40px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-rose-300 border border-rose-500/30 text-xs font-bold cursor-pointer"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
        </div>
      )}

      {tab === 'order_chats' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOrderChatFilter('all')}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold border cursor-pointer ${
                  orderChatFilter === 'all'
                    ? 'bg-emerald-600 text-white border-emerald-400/60'
                    : 'bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                Semua ({orderChats.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderChatFilter('unread')}
                className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold border cursor-pointer ${
                  orderChatFilter === 'unread'
                    ? 'bg-rose-600 text-white border-rose-400/60'
                    : 'bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                Belum dibaca ({orderChats.filter((c) => c.unreadCount > 0).length})
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Semua chat pembeli ↔ penjual dari seluruh toko muncul otomatis di sini.
            </p>
          </div>

          {(() => {
            const visibleChats =
              orderChatFilter === 'unread'
                ? orderChats.filter((c) => c.unreadCount > 0)
                : orderChats;
            if (visibleChats.length === 0) {
              return (
                <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
                  {orderChatFilter === 'unread'
                    ? 'Tidak ada chat pesanan yang belum dibaca.'
                    : 'Belum ada percakapan pembeli dan penjual di pesanan mana pun.'}
                </div>
              );
            }
            return visibleChats.map((c) => {
              const statusMeta = getOrderStatusMeta(c.status);
              const isOpen = openMonitorOrderId === c.orderId;
              return (
                <article
                  key={c.orderId}
                  className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-white">
                          #{c.orderCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {c.unreadCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/35">
                            {c.unreadCount} belum dibaca
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 truncate">
                        {c.productName} • <strong className="text-indigo-300">{c.shopName}</strong> • Pembeli: {c.buyerName}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        Terakhir ({c.lastSenderRole === 'admin' ? 'Admin' : c.lastSenderRole === 'seller' ? 'Penjual' : 'Pembeli'}): {c.lastMessage}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMonitorOrderId((prev) => (prev === c.orderId ? null : c.orderId))
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isOpen ? 'Tutup Pantauan' : `Pantau / Balas (${c.messageCount})`}</span>
                    </button>
                  </div>

                  {isOpen && token && (
                    <OrderChatPanel
                      orderId={c.orderId}
                      orderCode={c.orderCode}
                      accessToken={token}
                      viewerMode="admin"
                      onRead={() => {
                        setOrderChats((prev) => {
                          const updated = prev.map((row) =>
                            row.orderId === c.orderId ? { ...row, unreadCount: 0 } : row
                          );
                          setUnreadOrderChatTotal(
                            updated.reduce((sum, r) => sum + r.unreadCount, 0)
                          );
                          return updated;
                        });
                      }}
                    />
                  )}
                </article>
              );
            });
          })()}
        </div>
      )}

      {tab === 'messages' && (
        <div className="space-y-3">
          {threads.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
              Belum ada pesan dari pembeli.
            </div>
          ) : (
            threads.map((t) => (
              <article key={t.userId} className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-white truncate">{t.displayName}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {t.robloxUsername ? `Roblox: ${t.robloxUsername} • ` : ''}
                      ID: {t.userId.slice(0, 8)}
                    </p>
                  </div>
                  {t.unreadCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                      {t.unreadCount} belum dibaca
                    </span>
                  )}
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {t.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        m.senderRole === 'admin'
                          ? 'bg-emerald-950/40 border-emerald-500/30 ml-6'
                          : 'bg-slate-950/80 border-slate-800 mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-slate-400">
                        <span className="font-bold text-slate-200">
                          {m.senderRole === 'admin' ? 'Admin' : t.displayName}
                        </span>
                        <span>{new Date(m.createdAt).toLocaleString('id-ID')}</span>
                      </div>
                      <p className="text-slate-100 whitespace-pre-wrap">{m.message}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={(e) => handleReplyMessage(e, t.userId)} className="flex gap-2">
                  <input
                    type="text"
                    value={replyDrafts[t.userId] || ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [t.userId]: e.target.value }))
                    }
                    placeholder={`Balas ${t.displayName}...`}
                    className="field-input flex-1 min-w-0 !min-h-[44px]"
                  />
                  <button
                    type="submit"
                    disabled={sendingReplyFor === t.userId || !(replyDrafts[t.userId] || '').trim()}
                    aria-label={`Kirim balasan ke ${t.displayName}`}
                    className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white inline-flex items-center justify-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Balas</span>
                  </button>
                </form>
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
              Belum ada pesanan masuk.
            </div>
          ) : (
            orders.map((o) => {
              const meta = getOrderStatusMeta(o.status);
              return (
                <article key={o.id} className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-white">#{o.order_code}</p>
                      <p className="text-xs text-slate-400">
                        {o.product_name_snapshot} ({o.qty}x) • {formatIdr(o.total_idr)}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Kontak: <strong>{o.buyer_contact}</strong>
                    {o.roblox_username ? ` • Roblox: ${o.roblox_username}` : ''} • Tipe:{' '}
                    <strong>{o.fulfillment_type_snapshot}</strong>
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {o.status === 'pending_payment' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOrderAction(o.id, 'verify_manual_payment')}
                          className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                        >
                          Verifikasi Lunas Manual
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrderAction(o.id, 'cancel_order')}
                          className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 text-xs font-bold"
                        >
                          Batalkan &amp; Lepas Stok
                        </button>
                      </>
                    )}
                    {(o.status === 'paid_pending_admin' ||
                      o.status === 'paid_needs_review' ||
                      o.status === 'delivered') && (
                      <button
                        type="button"
                        onClick={() => handleOrderAction(o.id, 'complete_manual_queue')}
                        className="min-h-[40px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                      >
                        {o.status === 'delivered' ? 'Paksa Selesai' : 'Tandai Selesai'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateProduct} className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
            <h2 className="text-sm font-extrabold text-white">Tambah Produk Roblox Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="prod-name" className="block text-xs font-bold text-slate-300">
                  Nama Produk <span className="text-rose-400">*</span>
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Contoh: Roblox Gift Card 200 Robux"
                  className="field-input"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prod-slug" className="block text-xs font-bold text-slate-300">
                  Slug URL (opsional)
                </label>
                <input
                  id="prod-slug"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={prodSlug}
                  onChange={(e) => setProdSlug(e.target.value)}
                  placeholder={slugifyName(prodName) || 'otomatis-dari-nama'}
                  className="field-input"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prod-cat" className="block text-xs font-bold text-slate-300">
                  Kategori
                </label>
                <input
                  id="prod-cat"
                  type="text"
                  required
                  value={prodCatName}
                  onChange={(e) => setProdCatName(e.target.value)}
                  placeholder="Robux & Gift Card"
                  className="field-input"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prod-price" className="block text-xs font-bold text-slate-300">
                  Harga (IDR) <span className="text-rose-400">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min={0}
                  required
                  inputMode="numeric"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-300">Tipe Pengiriman</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-700 bg-slate-900/70 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="prodType"
                    value="auto_stock"
                    checked={prodType === 'auto_stock'}
                    onChange={() => {
                      setProdType('auto_stock');
                      setProdEta('Otomatis Instan');
                    }}
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <strong className="block text-white">auto_stock</strong>
                    <span className="text-slate-400">Kode/akun otomatis terbuka setelah lunas.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-700 bg-slate-900/70 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name="prodType"
                    value="manual_queue"
                    checked={prodType === 'manual_queue'}
                    onChange={() => {
                      setProdType('manual_queue');
                      setProdEta('5 - 30 Menit');
                    }}
                    className="mt-0.5 accent-indigo-500"
                  />
                  <span>
                    <strong className="block text-white">manual_queue</strong>
                    <span className="text-slate-400">Wajib Username Roblox, antrean admin.</span>
                  </span>
                </label>
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {prodType === 'manual_queue' && (
                <div className="space-y-1.5">
                  <label htmlFor="prod-manual-stock" className="block text-xs font-bold text-slate-300">
                    Stok Awal (manual_queue)
                  </label>
                  <input
                    id="prod-manual-stock"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={prodManualStock}
                    onChange={(e) => setProdManualStock(e.target.value)}
                    className="field-input"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <label htmlFor="prod-eta" className="block text-xs font-bold text-slate-300">
                  Estimasi Pengiriman
                </label>
                <input
                  id="prod-eta"
                  type="text"
                  value={prodEta}
                  onChange={(e) => setProdEta(e.target.value)}
                  className="field-input"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prod-desc" className="block text-xs font-bold text-slate-300">
                Deskripsi Singkat
              </label>
              <textarea
                id="prod-desc"
                rows={2}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder="Aturan singkat / isi paket produk..."
                className="field-input"
              />
            </div>

            {token && (
              <ImageUploadField
                label="Foto Produk (opsional)"
                folder="products"
                shape="banner"
                value={prodImageUrl}
                accessToken={token}
                onChange={setProdImageUrl}
              />
            )}

            <button
              type="submit"
              disabled={creatingProd}
              className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold"
            >
              {creatingProd ? 'Menyimpan...' : 'Simpan Produk Baru'}
            </button>
          </form>

          <div className="space-y-2.5">
            {products.length === 0 ? (
              <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
                Belum ada produk di katalog.
              </div>
            ) : (
              products.map((p) => (
                <article key={p.id} className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3">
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
                        <p className="text-xs text-slate-400">
                          {formatIdr(p.price_idr)} • {p.fulfillment_type} •{' '}
                          {p.fulfillment_type === 'auto_stock'
                            ? `Ready: ${p.digitalCounts.available} (Reserved: ${p.digitalCounts.reserved}, Sold: ${p.digitalCounts.sold})`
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
                        onClick={() => handlePatchProduct(p.id, { isActive: !p.is_active })}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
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
                      minPrice={0}
                      onSave={(patch: ProductEditPatch) => handlePatchProduct(p.id, patch)}
                      onCancel={() => setEditingProductId(null)}
                    />
                  )}
                  {token && (
                    <div className="pt-2 border-t border-slate-800/70">
                      <ImageUploadField
                        label="Foto Produk"
                        folder="products"
                        shape="banner"
                        compact
                        value={p.image_url || ''}
                        accessToken={token}
                        onChange={(url) => handlePatchProduct(p.id, { imageUrl: url })}
                      />
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-2.5">
          {logs.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800">
              Belum ada log insiden fulfillment.
            </div>
          ) : (
            logs.map((l) => (
              <div
                key={l.id}
                className={`rounded-2xl border p-3.5 text-xs space-y-1 ${
                  l.severity === 'error'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-100'
                    : l.severity === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-100'
                      : 'bg-slate-900 border-slate-800 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>{l.event_type} {l.order_code ? `• #${l.order_code}` : ''}</span>
                  <span className="text-[10px] opacity-75">
                    {new Date(l.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
                <p>{l.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'stock' && (
        products.filter((p) => p.fulfillment_type === 'auto_stock').length === 0 ? (
          <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-800 space-y-2">
            <p>Belum ada produk bertipe <strong>auto_stock</strong>.</p>
            <button
              type="button"
              onClick={() => setTab('products')}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
            >
              Tambah Produk di Tab Produk
            </button>
          </div>
        ) : (
        <form onSubmit={handleBulkAddStock} className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="stock-product" className="block text-xs font-bold text-slate-300">
              Pilih Produk (auto_stock)
            </label>
            <select
              id="stock-product"
              value={selectedProdId}
              onChange={(e) => setSelectedProdId(e.target.value)}
              className="field-input"
            >
              {products
                .filter((p) => p.fulfillment_type === 'auto_stock')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (ready: {p.digitalCounts.available}, reserved: {p.digitalCounts.reserved}, sold: {p.digitalCounts.sold})
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="stock-lines" className="block text-xs font-bold text-slate-300">
              Kode / Akun Digital (1 baris = 1 stok)
            </label>
            <textarea
              id="stock-lines"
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
            className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold"
          >
            Tambahkan Stok Rahasia
          </button>
        </form>
        )
      )}

      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
          <label className="flex items-center gap-3 text-sm font-bold text-slate-200">
            <input
              type="checkbox"
              checked={storeOpen}
              onChange={(e) => setStoreOpen(e.target.checked)}
              className="w-5 h-5 accent-emerald-500"
            />
            Toko Buka (terima checkout baru)
          </label>
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-slate-300">Mode Pembayaran (Flag Switch)</legend>
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input
                type="radio"
                name="adminPaymentMode"
                value="auto_gateway"
                checked={paymentMode === 'auto_gateway'}
                onChange={() => setPaymentMode('auto_gateway')}
                className="accent-indigo-500"
              />
              auto_gateway (Webhook otomatis / Sandbox Mock)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input
                type="radio"
                name="adminPaymentMode"
                value="manual_qris"
                checked={paymentMode === 'manual_qris'}
                onChange={() => setPaymentMode('manual_qris')}
                className="accent-emerald-500"
              />
              manual_qris (Fallback manual QRIS + verifikasi admin)
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor="setting-wa" className="block text-xs font-bold text-slate-300">
              Nomor WhatsApp Admin (format 62...)
            </label>
            <input
              id="setting-wa"
              type="text"
              required
              pattern="62[0-9]{8,15}"
              value={waNumber}
              onChange={(e) => setWaNumber(e.target.value)}
              className="field-input"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="setting-qris" className="block text-xs font-bold text-slate-300">
              Path / URL Gambar QRIS
            </label>
            <input
              id="setting-qris"
              type="text"
              required
              value={qrisUrl}
              onChange={(e) => setQrisUrl(e.target.value)}
              className="field-input"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold"
          >
            Simpan Pengaturan
          </button>
        </form>
      )}
    </div>
  );
}
