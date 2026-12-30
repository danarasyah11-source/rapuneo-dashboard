'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getOrderStatusMeta } from '@/lib/format';
import { useApp } from '@/components/AppContext';

interface BuyerOrderRow {
  id: string;
  orderCode: string;
  productName: string;
  fulfillmentType: 'auto_stock' | 'manual_queue';
  qty: number;
  totalIdr: number;
  robloxUsername: string | null;
  status: string;
  createdAt: string;
  digitalSecrets: string[];
}

interface OrderTrackerClientProps {
  initialOrderCode: string;
  initialContact: string;
}

interface LookupResponse {
  order: {
    orderCode: string;
    productName: string;
    fulfillmentType: 'auto_stock' | 'manual_queue';
    qty: number;
    unitPriceIdr: number;
    uniqueCode: number;
    totalIdr: number;
    robloxUsername: string | null;
    paymentMode: string;
    paymentProvider: string;
    status: string;
    createdAt: string;
    paidAt: string | null;
    fulfilledAt: string | null;
    completedAt: string | null;
  };
  payment: {
    provider: string;
    providerRef: string | null;
    status: string;
    qrisFallbackUrl: string;
  } | null;
  digitalSecrets: string[];
  waHelpUrl: string;
}

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export default function OrderTrackerClient({
  initialOrderCode,
  initialContact,
}: OrderTrackerClientProps) {
  const { accessToken } = useApp();
  const [orderCode, setOrderCode] = useState(initialOrderCode);
  const [buyerContact, setBuyerContact] = useState(initialContact);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState<LookupResponse | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [myOrders, setMyOrders] = useState<BuyerOrderRow[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);

  useEffect(() => {
    if (!accessToken) {
      setMyOrders([]);
      return;
    }
    let mounted = true;
    setLoadingMine(true);
    fetch('/api/buyer/orders', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { orders?: BuyerOrderRow[] } | null) => {
        if (!mounted || !json?.orders) return;
        setMyOrders(json.orders);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingMine(false);
      });
    return () => {
      mounted = false;
    };
  }, [accessToken]);

  async function runLookup(code: string, contact: string) {
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/orders/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: code.trim().toUpperCase(),
          buyerContact: contact.trim(),
        }),
      });
      const json = (await res.json()) as LookupResponse & { error?: string };
      if (!res.ok) {
        setData(null);
        setErrorMsg(json.error || 'Pesanan tidak ditemukan.');
        return;
      }
      setData(json);
    } catch {
      setErrorMsg('Koneksi bermasalah saat memeriksa status pesanan.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    runLookup(orderCode, buyerContact);
  }

  async function copySecret(idx: number, secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      setCopiedIdx(null);
    }
  }

  const statusMeta = data ? getOrderStatusMeta(data.order.status) : null;

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Transaksi &amp; Cek Pesanan</h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Lihat riwayat pesanan akunmu atau lacak pesanan dengan Kode Pesanan dan kontak checkout.
          Produk digital hanya terbuka setelah pembayaran terkonfirmasi server.
        </p>
      </div>

      {accessToken ? (
        <section className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-white">Pesanan Akun Saya</h2>
          {loadingMine ? (
            <div className="glass-card rounded-2xl p-4 text-xs text-slate-400">Memuat riwayat pesanan...</div>
          ) : myOrders.length === 0 ? (
            <div className="glass-card rounded-2xl p-4 text-xs text-slate-400">
              Belum ada pesanan di akun ini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {myOrders.map((o) => {
                const meta = getOrderStatusMeta(o.status);
                return (
                  <article key={o.id} className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-300">{o.orderCode}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-white">
                      {o.productName} ({o.qty}x)
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{new Date(o.createdAt).toLocaleString('id-ID')}</span>
                      <span className="font-extrabold text-amber-300 tabular-nums">{formatIdr(o.totalIdr)}</span>
                    </div>
                    {o.robloxUsername && (
                      <div className="text-xs text-slate-300">
                        Username Roblox: <strong className="text-white">{o.robloxUsername}</strong>
                      </div>
                    )}
                    {o.digitalSecrets.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {o.digitalSecrets.map((secret, idx) => (
                          <div
                            key={`${o.id}-${idx}`}
                            className="p-2.5 rounded-xl bg-slate-950 border border-emerald-500/35 flex items-center justify-between gap-2"
                          >
                            <code className="text-xs font-mono text-emerald-300 break-all">{secret}</code>
                            <button
                              type="button"
                              onClick={() => copySecret(idx + 1000 + o.orderCode.charCodeAt(4), secret)}
                              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 text-xs font-bold text-white shrink-0 cursor-pointer"
                            >
                              {copiedIdx === idx + 1000 + o.orderCode.charCodeAt(4) ? 'Disalin' : 'Salin'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <div className="glass-card rounded-2xl p-4 border border-indigo-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-300">Punya akun pembeli? Masuk agar semua transaksi tampil otomatis.</span>
          <Link href="/akun" className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 text-white font-bold inline-flex items-center">
            Daftar / Masuk
          </Link>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="glass-card rounded-3xl p-5 border border-slate-800 space-y-4"
      >
        <div className="space-y-1.5">
          <label htmlFor="lookup-order-code" className="block text-sm font-bold text-slate-200">
            Kode Pesanan <span className="text-rose-400">*</span>
          </label>
          <input
            id="lookup-order-code"
            name="orderCode"
            type="text"
            required
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="RPN-XXXXXXXX"
            value={orderCode}
            onChange={(e) => setOrderCode(e.target.value)}
            className="field-input uppercase tracking-wider font-bold"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="lookup-contact" className="block text-sm font-bold text-slate-200">
            Kontak saat Checkout (WhatsApp / Email) <span className="text-rose-400">*</span>
          </label>
          <input
            id="lookup-contact"
            name="buyerContact"
            type="text"
            required
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="0812xxxx / nama@email.com"
            value={buyerContact}
            onChange={(e) => setBuyerContact(e.target.value)}
            className="field-input"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/35 p-3 flex items-start gap-2 text-xs sm:text-sm text-rose-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
          <span>{loading ? 'Mencari...' : 'Periksa Status Pesanan'}</span>
        </button>
      </form>

      {data && statusMeta && (
        <section className="glass-card rounded-3xl p-5 border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-slate-400">Order ID</p>
              <p className="text-lg font-extrabold text-white tracking-wide">
                #{data.order.orderCode}
              </p>
            </div>
            <span
              className={`px-3 py-1.5 rounded-full text-xs font-extrabold border ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {statusMeta.description}
          </p>

          <dl className="grid grid-cols-2 gap-3 text-xs sm:text-sm rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
            <div>
              <dt className="text-slate-400">Produk</dt>
              <dd className="font-bold text-white">{data.order.productName}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Jumlah</dt>
              <dd className="font-bold text-white">{data.order.qty}x</dd>
            </div>
            <div>
              <dt className="text-slate-400">Total Bayar</dt>
              <dd className="font-extrabold text-emerald-400 tabular-nums">
                {formatIdr(data.order.totalIdr)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Tipe Proses</dt>
              <dd className="font-bold text-indigo-300">{data.order.fulfillmentType}</dd>
            </div>
            {data.order.robloxUsername && (
              <div className="col-span-2">
                <dt className="text-slate-400">Username Roblox</dt>
                <dd className="font-bold text-white">{data.order.robloxUsername}</dd>
              </div>
            )}
          </dl>

          {/* Digital Secret Box */}
          {data.order.fulfillmentType === 'auto_stock' && (
            data.digitalSecrets.length > 0 ? (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  <span>Produk Digital Kamu (Siap Disalin)</span>
                </div>
                <div className="space-y-2">
                  {data.digitalSecrets.map((secret, idx) => (
                    <div
                      key={`${idx}-${secret.slice(0, 4)}`}
                      className="flex items-center justify-between gap-2 bg-slate-950/90 border border-emerald-500/30 rounded-xl p-3"
                    >
                      <code className="text-xs sm:text-sm font-bold text-white break-all select-all">
                        {secret}
                      </code>
                      <button
                        type="button"
                        onClick={() => copySecret(idx, secret)}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedIdx === idx ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedIdx === idx ? 'Disalin' : 'Salin'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center gap-3 text-xs text-slate-400">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  Kode digital masih terkunci sampai server menerima konfirmasi pembayaran lunas resmi.
                </span>
              </div>
            )
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => runLookup(orderCode, buyerContact)}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang Status</span>
            </button>
            <a
              href={data.waHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <span>Bantuan Admin WA</span>
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
