'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { getOrderStatusMeta } from '@/lib/format';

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
  fulfillment_type: 'auto_stock' | 'manual_queue';
  price_idr: number;
  manual_stock: number;
  digitalCounts: { available: number; reserved: number; sold: number };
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
  const [tab, setTab] = useState<'orders' | 'logs' | 'stock' | 'settings'>('orders');

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [storeOpen, setStoreOpen] = useState(true);
  const [paymentMode, setPaymentMode] = useState<'auto_gateway' | 'manual_qris'>('auto_gateway');
  const [waNumber, setWaNumber] = useState('6281234567890');
  const [qrisUrl, setQrisUrl] = useState('/qris.png');

  const [selectedProdId, setSelectedProdId] = useState('');
  const [stockLines, setStockLines] = useState('');
  const [loadingData, setLoadingData] = useState(false);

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
      const [ordRes, logRes, prodRes, setRes] = await Promise.all([
        fetch('/api/admin/orders', { headers }),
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
      setLogs(logJson.logs || []);
      const prods = prodJson.products || [];
      setProducts(prods);
      if (!selectedProdId) {
        const autoProd = prods.find((p) => p.fulfillment_type === 'auto_stock');
        if (autoProd) setSelectedProdId(autoProd.id);
      }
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
          { key: 'orders', label: `Pesanan (${orders.length})` },
          { key: 'logs', label: `Log Insiden (${logs.length})` },
          { key: 'stock', label: 'Stok Kode' },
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

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.map((o) => {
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
                  {(o.status === 'paid_pending_admin' || o.status === 'paid_needs_review') && (
                    <button
                      type="button"
                      onClick={() => handleOrderAction(o.id, 'complete_manual_queue')}
                      className="min-h-[40px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                    >
                      Tandai Selesai
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-2.5">
          {logs.map((l) => (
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
          ))}
        </div>
      )}

      {tab === 'stock' && (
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
