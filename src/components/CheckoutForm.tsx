'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { PublicProduct } from '@/components/CatalogClient';
import { useApp } from '@/components/AppContext';

interface CheckoutFormProps {
  product: PublicProduct;
  storeOpen: boolean;
  defaultPaymentMode: 'auto_gateway' | 'manual_qris';
  paymentProvider?: string;
  isSandbox?: boolean;
  mockSimulatorEnabled: boolean;
}

interface CheckoutResponse {
  order: {
    orderCode: string;
    productName: string;
    fulfillmentType: 'auto_stock' | 'manual_queue';
    qty: number;
    unitPriceIdr: number;
    uniqueCode: number;
    totalIdr: number;
    status: string;
    expiresAt: string;
  };
  payment: {
    mode: 'auto_gateway' | 'manual_qris';
    provider: string;
    providerRef: string | null;
    paymentUrl: string | null;
    qrString: string | null;
    qrisFallbackUrl: string;
    instructions: string;
    waConfirmUrl: string;
  };
}

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

export default function CheckoutForm({
  product,
  storeOpen,
  defaultPaymentMode,
  paymentProvider = 'manual',
  isSandbox = false,
  mockSimulatorEnabled,
}: CheckoutFormProps) {
  const { accessToken, profile, authLoading, refreshBuyerData } = useApp();
  const [qty, setQty] = useState(1);
  const [buyerContact, setBuyerContact] = useState('');
  const [robloxUsername, setRobloxUsername] = useState('');
  const [preferredMode, setPreferredMode] = useState<'auto_gateway' | 'manual_qris'>(
    defaultPaymentMode
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<CheckoutResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simMessage, setSimMessage] = useState('');

  useEffect(() => {
    if (!profile) return;
    setBuyerContact((prev) => prev || profile.phoneOrWa || profile.email);
    setRobloxUsername((prev) => prev || profile.robloxUsername || '');
  }, [profile]);

  const needsRobloxUsername =
    product.fulfillment_type === 'manual_queue' || product.requires_roblox_username;
  const maxStock = Math.max(0, product.available_stock);
  const estimatedTotal = product.price_idr * qty;
  const isOwnProduct = Boolean(
    profile?.userId && product.seller_id && profile.userId === product.seller_id
  );
  const needsLogin = !authLoading && !accessToken;

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg('');

    if (authLoading) return;
    if (!accessToken) {
      setErrorMsg('Silakan masuk atau daftar akun pembeli terlebih dahulu di tab Akun.');
      return;
    }
    if (isOwnProduct) {
      setErrorMsg('Kamu tidak bisa membeli produk dari tokomu sendiri.');
      return;
    }
    if (!storeOpen) {
      setErrorMsg('Toko sedang tutup sementara. Coba lagi saat toko buka.');
      return;
    }
    if (maxStock <= 0) {
      setErrorMsg('Maaf, stok produk ini sedang habis.');
      return;
    }
    if (buyerContact.trim().length < 5) {
      setErrorMsg('Masukkan nomor WhatsApp atau email aktif (minimal 5 karakter).');
      return;
    }
    if (needsRobloxUsername && !/^[A-Za-z0-9_]{3,20}$/.test(robloxUsername.trim())) {
      setErrorMsg('Username Roblox wajib 3-20 karakter (huruf, angka, atau garis bawah).');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      };

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          productId: product.id,
          qty,
          buyerContact: buyerContact.trim(),
          robloxUsername: robloxUsername.trim() || undefined,
          preferredMode,
        }),
      });

      const data = (await res.json()) as CheckoutResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal membuat pesanan. Coba lagi.');
        return;
      }

      setResult(data);
      if (accessToken) refreshBuyerData();
    } catch {
      setErrorMsg('Koneksi bermasalah saat membuat pesanan. Coba ulangi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulateMockPay() {
    if (!result) return;
    setSimulating(true);
    setSimMessage('');
    try {
      const res = await fetch('/api/mock-pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderCode: result.order.orderCode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: { status?: string; outcome?: string };
      };
      if (!res.ok) {
        setSimMessage(data.error || 'Simulasi pembayaran gagal.');
        return;
      }
      setSimMessage(
        `Webhook sandbox terkirim! Status pesanan sekarang: ${data.result?.status || data.result?.outcome}. Buka halaman Cek Pesanan untuk melihat hasil.`
      );
    } catch {
      setSimMessage('Gagal menghubungi simulator sandbox.');
    } finally {
      setSimulating(false);
    }
  }

  if (result) {
    return (
      <section className="glass-card rounded-3xl p-5 sm:p-6 border border-emerald-500/30 space-y-5">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Menunggu Pembayaran
          </span>
          <h2 className="text-xl font-extrabold text-white">Pesanan Berhasil Dibuat</h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {result.payment.instructions}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Kode Pesanan</p>
              <p className="text-base font-extrabold text-white tracking-wide truncate">
                {result.order.orderCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue('code', result.order.orderCode)}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'code' ? 'Disalin' : 'Salin'}
            </button>
          </div>

          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">
                Total Bayar {result.order.uniqueCode > 0 ? `(termasuk kode unik +${result.order.uniqueCode})` : ''}
              </p>
              <p className="text-base font-extrabold text-emerald-400 tabular-nums">
                {formatIdr(result.order.totalIdr)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue('total', String(result.order.totalIdr))}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedKey === 'total' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'total' ? 'Disalin' : 'Salin'}
            </button>
          </div>
        </div>

        {result.payment.mode === 'auto_gateway' &&
          result.payment.provider === 'midtrans' &&
          result.payment.paymentUrl && (
            <div className="rounded-2xl bg-slate-950/80 border border-indigo-500/35 p-4 sm:p-5 flex flex-col items-center gap-3 text-center">
              <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-indigo-200">
                <QrCode className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>Scan QRIS Dinamis (Otomatis Lunas)</span>
              </div>
              <img
                src={result.payment.paymentUrl}
                alt={`QRIS pembayaran untuk pesanan ${result.order.orderCode}`}
                className="w-60 max-w-full rounded-2xl bg-white p-2.5 border border-slate-700"
              />
              <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                Scan QRIS ini dengan <strong className="text-white">DANA, GoPay, OVO, ShopeePay, atau m-Banking</strong>.
                Status pesanan otomatis menjadi <strong className="text-emerald-400">LUNAS</strong> dalam beberapa detik
                setelah dibayar — <strong className="text-white">tidak perlu kirim bukti transfer</strong>.
              </p>
            </div>
          )}

        {(result.payment.mode === 'manual_qris' || !result.payment.paymentUrl) && (
          <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 flex flex-col items-center gap-3 text-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
              <QrCode className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Scan QRIS Pembayaran</span>
            </div>
            <img
              src={result.payment.qrisFallbackUrl || '/qris.png'}
              alt="QRIS Pembayaran RAPUNEO"
              className="w-56 max-w-full rounded-2xl bg-white p-2 border border-slate-700"
            />
            <a
              href={result.payment.waConfirmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <span>Kirim Bukti ke WhatsApp Admin</span>
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        )}

        {mockSimulatorEnabled && result.payment.provider === 'mock' && (
          <div className="rounded-2xl bg-indigo-500/10 border border-indigo-400/30 p-4 space-y-2.5">
            <p className="text-xs font-bold text-indigo-200">
              Simulator Sandbox (Hanya Aktif di Local / Vercel Preview)
            </p>
            <button
              type="button"
              onClick={handleSimulateMockPay}
              disabled={simulating}
              className="w-full min-h-[48px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <Zap className="w-4 h-4" aria-hidden="true" />
              <span>{simulating ? 'Mengirim Webhook Sandbox...' : 'Simulasikan Pembayaran Lunas (Mock Webhook)'}</span>
            </button>
            {simMessage && (
              <p role="status" className="text-xs text-emerald-300 font-medium">
                {simMessage}
              </p>
            )}
          </div>
        )}

        <Link
          href={`/cek-pesanan?order=${encodeURIComponent(result.order.orderCode)}&contact=${encodeURIComponent(buyerContact.trim())}`}
          className="w-full min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
        >
          <span>Buka Halaman Cek Status Pesanan</span>
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="glass-card rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-5"
      aria-labelledby="checkout-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="checkout-heading" className="text-lg font-extrabold text-white">
          Form Checkout
        </h2>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          Harga diverifikasi server
        </span>
      </div>

      {/* Contact field */}
      <div className="space-y-1.5">
        <label htmlFor="buyer-contact" className="block text-sm font-bold text-slate-200">
          Nomor WhatsApp atau Email <span className="text-rose-400">*</span>
        </label>
        <p id="buyer-contact-hint" className="text-xs text-slate-400">
          Dipakai untuk verifikasi saat membuka kode digital di halaman Cek Pesanan.
        </p>
        <input
          id="buyer-contact"
          name="buyerContact"
          type="text"
          required
          minLength={5}
          maxLength={120}
          autoComplete="tel email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={needsRobloxUsername ? 'next' : 'done'}
          aria-describedby="buyer-contact-hint"
          value={buyerContact}
          onChange={(e) => setBuyerContact(e.target.value)}
          placeholder="0812xxxx / nama@email.com"
          className="field-input"
        />
      </div>

      {/* Conditional Roblox Username */}
      {needsRobloxUsername && (
        <div className="space-y-1.5">
          <label htmlFor="roblox-username" className="block text-sm font-bold text-slate-200">
            Username Roblox <span className="text-rose-400">*</span>
          </label>
          <p id="roblox-username-hint" className="text-xs text-slate-400">
            3–20 karakter (huruf, angka, atau garis bawah). Pastikan bukan Display Name.
          </p>
          <input
            id="roblox-username"
            name="robloxUsername"
            type="text"
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]{3,20}"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-describedby="roblox-username-hint"
            value={robloxUsername}
            onChange={(e) => setRobloxUsername(e.target.value)}
            placeholder="Contoh: RapuneoPlayer"
            className="field-input"
          />
        </div>
      )}

      {/* Quantity stepper */}
      <div className="space-y-1.5">
        <span className="block text-sm font-bold text-slate-200">Jumlah</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setQty((prev) => Math.max(1, prev - 1))}
            disabled={qty <= 1}
            aria-label="Kurangi jumlah"
            className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center transition"
          >
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="min-w-[3rem] text-center text-lg font-extrabold text-white tabular-nums">
            {qty}
          </span>
          <button
            type="button"
            onClick={() => setQty((prev) => Math.min(Math.max(1, maxStock), prev + 1))}
            disabled={qty >= maxStock}
            aria-label="Tambah jumlah"
            className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center transition"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs text-slate-400">
            Stok tersedia: <strong className="text-slate-200">{maxStock}</strong>
          </span>
        </div>
      </div>

      {/* Payment mode choice */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-slate-200 mb-1">Metode Pembayaran</legend>
        <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-700 bg-slate-900/70 cursor-pointer hover:border-indigo-400/50 transition">
          <input
            type="radio"
            name="preferredMode"
            value="auto_gateway"
            checked={preferredMode === 'auto_gateway'}
            onChange={() => setPreferredMode('auto_gateway')}
            className="mt-1 accent-indigo-500 w-4 h-4 shrink-0"
          />
          <span className="text-xs sm:text-sm">
            <span className="block font-bold text-white">
              {mockSimulatorEnabled
                ? 'QRIS / Payment Gateway Otomatis (Sandbox)'
                : 'QRIS Otomatis (Verifikasi Instan)'}
            </span>
            <span className="text-slate-400">
              {defaultPaymentMode === 'manual_qris'
                ? 'Segera aktif setelah akun payment gateway siap — sementara pesanan diarahkan ke QRIS manual.'
                : paymentProvider === 'midtrans'
                  ? 'Scan QRIS via DANA / GoPay / OVO / ShopeePay / m-Banking — status otomatis lunas tanpa kirim bukti.'
                  : mockSimulatorEnabled
                    ? 'Mode uji coba sandbox via webhook server.'
                    : 'Pembayaran terverifikasi otomatis oleh server tanpa perlu kirim bukti transfer.'}
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-700 bg-slate-900/70 cursor-pointer hover:border-emerald-400/50 transition">
          <input
            type="radio"
            name="preferredMode"
            value="manual_qris"
            checked={preferredMode === 'manual_qris'}
            onChange={() => setPreferredMode('manual_qris')}
            className="mt-1 accent-emerald-500 w-4 h-4 shrink-0"
          />
          <span className="text-xs sm:text-sm">
            <span className="block font-bold text-white">QRIS / Transfer Manual</span>
            <span className="text-slate-400">
              Mendapat kode unik nominal + verifikasi admin lewat WhatsApp.
            </span>
          </span>
        </label>
      </fieldset>

      {needsLogin && (
        <div className="rounded-2xl bg-indigo-500/15 border border-indigo-400/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-indigo-100">
          <div className="space-y-0.5">
            <p className="font-bold text-white">Akun Pembeli Diperlukan</p>
            <p className="text-indigo-200/90">
              Masuk atau daftar akun dulu sebelum membuat pesanan.
            </p>
          </div>
          <Link
            href="/akun"
            className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center justify-center shrink-0"
          >
            Masuk / Daftar
          </Link>
        </div>
      )}

      {isOwnProduct && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-amber-100">
          <div className="space-y-0.5">
            <p className="font-bold text-white">Ini Produk Tokomu Sendiri</p>
            <p className="text-amber-100/90">
              Kamu tidak bisa membeli produk milikmu sendiri memakai akun yang sama.
            </p>
          </div>
          <Link
            href="/penjual"
            className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 text-xs font-bold inline-flex items-center justify-center shrink-0"
          >
            Kelola Toko
          </Link>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/35 p-3 flex items-start gap-2 text-xs sm:text-sm text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isSandbox && preferredMode === 'auto_gateway' && (
        <div
          role="note"
          className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed"
        >
          <strong>Mode Uji Coba (Sandbox):</strong> Pembayaran otomatis sedang dalam tahap review Midtrans dan belum memotong uang asli.
        </div>
      )}

      <div className="pt-2 border-t border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-slate-400">Estimasi Total</span>
          <span className="text-xl font-extrabold text-emerald-400 tabular-nums">
            {formatIdr(estimatedTotal)}
          </span>
        </div>

        <button
          type="submit"
          disabled={submitting || authLoading || needsLogin || isOwnProduct || !storeOpen || maxStock <= 0}
          className="w-full min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-sm sm:text-base font-extrabold transition"
        >
          {submitting
            ? 'Membuat Pesanan...'
            : authLoading
              ? 'Memeriksa Akun...'
              : needsLogin
                ? 'Masuk Akun untuk Membeli'
                : isOwnProduct
                  ? 'Ini Produk Tokomu Sendiri'
                  : !storeOpen
                    ? 'Toko Tutup Sementara'
                    : maxStock <= 0
                      ? 'Stok Habis'
                      : `Buat Pesanan • ${formatIdr(estimatedTotal)}`}
        </button>

        <p className="text-[11px] text-slate-400 text-center leading-relaxed">
          Dengan membuat pesanan, kamu menyetujui{' '}
          <Link href="/syarat-ketentuan" className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2">
            Syarat &amp; Ketentuan
          </Link>{' '}
          dan{' '}
          <Link href="/kebijakan-refund" className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2">
            Kebijakan Refund
          </Link>{' '}
          RAPUNEO.
        </p>
      </div>
    </form>
  );
}
