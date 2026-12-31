'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  LogOut,
  Mail,
  PackageSearch,
  RefreshCw,
  Save,
  ShieldCheck,
  ShoppingCart,
  Store,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { useApp } from '@/components/AppContext';
import { formatIDR } from '@/lib/format';
import ImageUploadField from '@/components/ImageUploadField';

interface SellerProfileState {
  userId: string;
  shopName: string;
  shopSlug: string;
  description: string;
  waNumber: string;
  robloxUsername: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  rejectionReason: string;
  approvedAt: string | null;
}

interface WalletSummaryState {
  availableBalance: number;
  payoutPendingBalance: number;
  escrowOrdersCount: number;
}

function slugifyShopName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function normalizeWa62(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function getEmailInboxTarget(emailAddress: string): { label: string; href: string } {
  const domain = emailAddress.trim().toLowerCase().split('@')[1] || '';
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return { label: 'Buka Gmail Sekarang', href: 'https://mail.google.com/' };
  }
  if (domain.startsWith('yahoo.') || domain === 'ymail.com' || domain === 'rocketmail.com') {
    return { label: 'Buka Yahoo Mail', href: 'https://mail.yahoo.com/' };
  }
  if (
    domain.startsWith('outlook.') ||
    domain.startsWith('hotmail.') ||
    domain.startsWith('live.') ||
    domain === 'msn.com'
  ) {
    return { label: 'Buka Outlook Mail', href: 'https://outlook.live.com/mail/' };
  }
  if (domain === 'icloud.com' || domain === 'me.com' || domain === 'mac.com') {
    return { label: 'Buka iCloud Mail', href: 'https://www.icloud.com/mail' };
  }
  return { label: 'Buka Aplikasi Email', href: 'mailto:' };
}

export default function AccountClient() {
  const supabase = getSupabaseBrowserClient();
  const {
    accessToken,
    profile,
    authLoading,
    favoriteIds,
    cartCount,
    refreshBuyerData,
    signOut,
    openOverlay,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [displayName, setDisplayName] = useState('');
  const [robloxUsername, setRobloxUsername] = useState('');
  const [phoneOrWa, setPhoneOrWa] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [editName, setEditName] = useState('');
  const [editRoblox, setEditRoblox] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [walletSummary, setWalletSummary] = useState<WalletSummaryState | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileState | null>(null);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [showSellerForm, setShowSellerForm] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopSlug, setShopSlug] = useState('');
  const [shopWa, setShopWa] = useState('');
  const [shopRoblox, setShopRoblox] = useState('');
  const [shopDesc, setShopDesc] = useState('');
  const [sellerSubmitting, setSellerSubmitting] = useState(false);
  const [sellerError, setSellerError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('verified') === '1') {
        showToast('Email berhasil diverifikasi! Akunmu siap dipakai.');
        setInfoMsg('Email berhasil diverifikasi! Kamu sudah siap berbelanja di RAPUNEO.');
        setVerifyEmail(null);
        params.delete('verified');
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // ignore URL parsing issues
    }
  }, [showToast]);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName || '');
      setEditRoblox(profile.robloxUsername || '');
      setEditPhone(profile.phoneOrWa || '');
      setEditAvatar(profile.avatarUrl || '');
      setShopRoblox((prev) => prev || profile.robloxUsername || '');
      setShopWa((prev) => prev || normalizeWa62(profile.phoneOrWa || ''));
    }
  }, [profile]);

  useEffect(() => {
    if (!accessToken) {
      setWalletSummary(null);
      setSellerProfile(null);
      return;
    }

    let cancelled = false;
    setLoadingExtra(true);
    const headers = { Authorization: `Bearer ${accessToken}` };

    Promise.all([
      fetch('/api/buyer/wallet', { headers }),
      fetch('/api/seller/profile', { headers }),
    ])
      .then(async ([wRes, sRes]) => {
        if (cancelled) return;
        if (wRes.ok) {
          const wj = (await wRes.json()) as {
            availableBalance?: number;
            payoutPendingBalance?: number;
            escrowOrders?: unknown[];
          };
          setWalletSummary({
            availableBalance: Number(wj.availableBalance || 0),
            payoutPendingBalance: Number(wj.payoutPendingBalance || 0),
            escrowOrdersCount: Array.isArray(wj.escrowOrders) ? wj.escrowOrders.length : 0,
          });
        }
        if (sRes.ok) {
          const sj = (await sRes.json()) as { seller?: SellerProfileState | null };
          const s = sj.seller || null;
          setSellerProfile(s);
          if (s) {
            setShopName(s.shopName);
            setShopSlug(s.shopSlug);
            setShopWa(s.waNumber);
            setShopRoblox(s.robloxUsername || '');
            setShopDesc(s.description || '');
          }
        }
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) setLoadingExtra(false);
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  async function handleSellerSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;
    setSellerError('');

    const finalSlug = slugifyShopName(shopSlug || shopName);
    const normalizedWa = normalizeWa62(shopWa);
    if (finalSlug.length < 2) {
      setSellerError('Slug toko minimal 2 karakter (huruf kecil, angka, tanda hubung).');
      return;
    }
    if (!/^62[0-9]{8,15}$/.test(normalizedWa)) {
      setSellerError('Nomor WhatsApp toko harus valid (contoh: 0812xxxx atau 62812xxxx).');
      return;
    }

    setSellerSubmitting(true);
    try {
      const res = await fetch('/api/seller/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          shopName: shopName.trim(),
          shopSlug: finalSlug,
          waNumber: normalizedWa,
          robloxUsername: shopRoblox.trim(),
          description: shopDesc.trim(),
        }),
      });
      const j = (await res.json()) as { seller?: SellerProfileState; error?: string };
      if (!res.ok || !j.seller) {
        setSellerError(j.error || 'Gagal mengirim pengajuan toko.');
        return;
      }
      setSellerProfile(j.seller);
      setShopSlug(j.seller.shopSlug);
      setShopWa(j.seller.waNumber);
      setShowSellerForm(false);
      await refreshBuyerData();
      showToast(
        j.seller.status === 'pending'
          ? 'Pengajuan toko terkirim, menunggu persetujuan Admin'
          : 'Data toko berhasil diperbarui'
      );
    } catch {
      setSellerError('Koneksi bermasalah. Coba ulangi.');
    } finally {
      setSellerSubmitting(false);
    }
  }

  function getVerifyRedirectUrl() {
    if (typeof window === 'undefined') return undefined;
    return `${window.location.origin}/akun?verified=1`;
  }

  async function handleResendVerification() {
    if (!supabase || !verifyEmail || resendCooldown > 0) return;
    setErrorMsg('');
    setInfoMsg('');
    setResendingEmail(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: verifyEmail,
        options: { emailRedirectTo: getVerifyRedirectUrl() },
      });
      if (error) {
        setErrorMsg(error.message || 'Gagal mengirim ulang email verifikasi.');
        return;
      }
      setResendCooldown(60);
      setInfoMsg('Email verifikasi baru sudah dikirim! Cek inbox atau folder Spam/Promosi.');
      showToast('Email verifikasi dikirim ulang');
    } catch {
      setErrorMsg('Koneksi bermasalah saat mengirim ulang email.');
    } finally {
      setResendingEmail(false);
    }
  }

  async function handleAuthSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!supabase) {
      setErrorMsg('Konfigurasi Supabase belum aktif di environment ini.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const cleanRoblox = robloxUsername.trim();
        const cleanEmail = email.trim();
        if (cleanRoblox && !/^[A-Za-z0-9_]{3,20}$/.test(cleanRoblox)) {
          setErrorMsg('Username Roblox harus 3-20 karakter huruf, angka, atau garis bawah.');
          setSubmitting(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: getVerifyRedirectUrl(),
          },
        });
        if (error) {
          setErrorMsg(error.message || 'Gagal mendaftarkan akun.');
          return;
        }

        if (data.session?.access_token) {
          await fetch('/api/buyer/profile', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.session.access_token}`,
            },
            body: JSON.stringify({
              displayName: displayName.trim() || cleanEmail.split('@')[0],
              robloxUsername: cleanRoblox,
              phoneOrWa: phoneOrWa.trim(),
            }),
          });
          await refreshBuyerData(data.session.access_token);
          showToast('Akun pembeli berhasil dibuat');
        } else {
          setVerifyEmail(cleanEmail);
          setResendCooldown(60);
          setInfoMsg(
            'Kami telah mengirim email verifikasi. Klik tombol di bawah untuk langsung membuka inbox emailmu.'
          );
        }
      } else {
        const cleanEmail = email.trim();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          const msg = error.message || '';
          if (/email not confirmed/i.test(msg)) {
            setVerifyEmail(cleanEmail);
            setInfoMsg('Akunmu belum diverifikasi. Buka email lalu klik tombol konfirmasi.');
            return;
          }
          setErrorMsg(msg || 'Email atau kata sandi salah.');
          return;
        }
        if (data.session?.access_token) {
          setVerifyEmail(null);
          await refreshBuyerData(data.session.access_token);
          showToast('Berhasil masuk ke akun pembeli');
        }
      }
    } catch {
      setErrorMsg('Koneksi bermasalah. Coba ulangi.');
    } finally {
      setSubmitting(false);
    }
  }

  async function saveAvatarImmediately(nextUrl: string) {
    setEditAvatar(nextUrl);
    if (!accessToken || !profile) return;
    setErrorMsg('');
    try {
      const res = await fetch('/api/buyer/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          displayName: (editName || profile.displayName || 'Pembeli').trim(),
          robloxUsername: (editRoblox || profile.robloxUsername || '').trim(),
          phoneOrWa: (editPhone || profile.phoneOrWa || '').trim(),
          avatarUrl: nextUrl,
        }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { error?: string };
        setErrorMsg(j.error || 'Gagal menyimpan foto profil.');
        return;
      }
      await refreshBuyerData();
      showToast(nextUrl ? 'Foto profil diperbarui' : 'Foto profil dihapus');
    } catch {
      setErrorMsg('Koneksi bermasalah saat menyimpan foto profil.');
    }
  }

  async function handleSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;
    setErrorMsg('');
    setSavingProfile(true);
    try {
      const res = await fetch('/api/buyer/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          displayName: editName.trim(),
          robloxUsername: editRoblox.trim(),
          phoneOrWa: editPhone.trim(),
          avatarUrl: editAvatar,
        }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(j.error || 'Gagal menyimpan profil.');
        return;
      }
      await refreshBuyerData();
      showToast('Profil tersimpan');
    } catch {
      setErrorMsg('Gagal menyimpan profil.');
    } finally {
      setSavingProfile(false);
    }
  }

  if (authLoading) {
    return (
      <div className="glass-card rounded-2xl p-6 text-center text-sm text-slate-400">
        Memuat status akun...
      </div>
    );
  }

  if (!accessToken || !profile) {
    if (verifyEmail) {
      const inbox = getEmailInboxTarget(verifyEmail);
      const isMailto = inbox.href.startsWith('mailto:');
      return (
        <div className="max-w-md mx-auto space-y-4">
          <div className="glass-card rounded-3xl p-5 sm:p-6 border border-emerald-500/35 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-400">
              <Mail className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-white tracking-tight">
                Cek Email untuk Verifikasi
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Link verifikasi sudah kami kirim ke:
                <strong className="block text-emerald-300 mt-1 break-all">{verifyEmail}</strong>
              </p>
            </div>

            {infoMsg && (
              <div role="status" className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-xs text-emerald-200 flex items-start gap-2 text-left">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
                <span>{infoMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <ol className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3.5 text-left text-xs text-slate-300 space-y-2 list-decimal list-inside">
              <li>
                Tekan tombol <strong className="text-white">{inbox.label}</strong> di bawah (cek juga folder <strong className="text-amber-300">Spam / Promosi</strong>).
              </li>
              <li>
                Buka email konfirmasi lalu tekan tombol <strong className="text-emerald-300">Confirm your mail / Verifikasi Email</strong>.
              </li>
              <li>Kamu akan langsung diarahkan kembali ke halaman Akun &amp; otomatis siap berbelanja.</li>
            </ol>

            <a
              href={inbox.href}
              {...(isMailto ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition"
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              <span>{inbox.label}</span>
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
            </a>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resendingEmail || resendCooldown > 0}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resendingEmail ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>
                  {resendCooldown > 0
                    ? `Kirim Ulang (${resendCooldown}d)`
                    : resendingEmail
                      ? 'Mengirim...'
                      : 'Kirim Ulang Email'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerifyEmail(null);
                  setMode('login');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-400/40 text-indigo-200 text-xs font-bold cursor-pointer"
              >
                Sudah Verifikasi → Masuk
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-md mx-auto space-y-4">
        <div className="glass-card rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-4">
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold text-white tracking-tight">Akun Pembeli RAPUNEO</h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Daftar atau masuk untuk menyimpan favorit, keranjang, pesan admin, notifikasi, dan riwayat pesanan.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className={`min-h-[40px] rounded-lg cursor-pointer transition ${
                mode === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Daftar Baru
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className={`min-h-[40px] rounded-lg cursor-pointer transition ${
                mode === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Masuk
            </button>
          </div>

          {infoMsg && (
            <div role="status" className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-200">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {mode === 'register' && (
              <>
                <div className="space-y-1">
                  <label htmlFor="acc-name" className="block text-xs font-bold text-slate-300">
                    Nama Panggilan <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Raka"
                    className="field-input"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-roblox" className="block text-xs font-bold text-slate-300">
                    Username Roblox (opsional)
                  </label>
                  <input
                    id="acc-roblox"
                    type="text"
                    value={robloxUsername}
                    onChange={(e) => setRobloxUsername(e.target.value)}
                    placeholder="Contoh: RakaPlayerID"
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="field-input"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="acc-wa" className="block text-xs font-bold text-slate-300">
                    WhatsApp (opsional)
                  </label>
                  <input
                    id="acc-wa"
                    type="tel"
                    value={phoneOrWa}
                    onChange={(e) => setPhoneOrWa(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="field-input"
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <label htmlFor="acc-email" className="block text-xs font-bold text-slate-300">
                Email <span className="text-rose-400">*</span>
              </label>
              <input
                id="acc-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                autoComplete="email"
                className="field-input"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="acc-pass" className="block text-xs font-bold text-slate-300">
                Kata Sandi <span className="text-rose-400">*</span>
              </label>
              <input
                id="acc-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="field-input"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'register'
                  ? 'Buat Akun Pembeli'
                  : 'Masuk'}
            </button>
          </form>
        </div>

        <div className="glass-card rounded-2xl p-3.5 border border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400">Pengelola toko?</span>
          <Link href="/admin" className="font-bold text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Buka Panel Admin</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="glass-card rounded-3xl p-5 border border-slate-800 flex items-center gap-3.5">
        {profile.avatarUrl ? (
          <img
            src={profile.avatarUrl}
            alt={`Foto profil ${profile.displayName}`}
            className="w-16 h-16 rounded-full object-cover border-2 border-indigo-400/50 bg-slate-900 shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-indigo-500 to-emerald-500 flex items-center justify-center text-white shrink-0">
            <UserCircle2 className="w-9 h-9" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold text-white truncate">{profile.displayName}</h1>
          <p className="text-xs text-slate-400 truncate">{profile.email}</p>
          <p className="text-xs text-emerald-400 font-semibold truncate">
            {profile.robloxUsername ? `Roblox: ${profile.robloxUsername}` : 'Username Roblox belum diatur'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-center">
        <Link href="/favorit" className="glass-card rounded-2xl p-3.5 border border-slate-800 hover:border-indigo-500/40 transition">
          <Heart className="w-4 h-4 text-rose-400 mx-auto mb-1" aria-hidden="true" />
          <div className="text-base font-extrabold text-white tabular-nums">{favoriteIds.size}</div>
          <div className="text-xs text-slate-400">Favorit</div>
        </Link>
        <button
          type="button"
          onClick={() => openOverlay('cart')}
          className="glass-card rounded-2xl p-3.5 border border-slate-800 hover:border-indigo-500/40 transition cursor-pointer"
        >
          <ShoppingCart className="w-4 h-4 text-amber-300 mx-auto mb-1" aria-hidden="true" />
          <div className="text-base font-extrabold text-white tabular-nums">{cartCount}</div>
          <div className="text-xs text-slate-400">Keranjang</div>
        </button>
        <Link href="/cek-pesanan" className="glass-card rounded-2xl p-3.5 border border-slate-800 hover:border-indigo-500/40 transition">
          <PackageSearch className="w-4 h-4 text-emerald-400 mx-auto mb-1" aria-hidden="true" />
          <div className="text-sm font-extrabold text-white mt-0.5">Riwayat</div>
          <div className="text-xs text-slate-400">Transaksi</div>
        </Link>
      </div>

      {/* Dompet & Saldo Escrow */}
      <section className="glass-card rounded-3xl p-5 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Dompet &amp; Saldo</span>
          </h2>
          {walletSummary && walletSummary.escrowOrdersCount > 0 && (
            <span className="text-[11px] font-bold text-indigo-300 tabular-nums">
              {walletSummary.escrowOrdersCount} transaksi escrow
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3 space-y-0.5">
            <div className="text-[11px] text-slate-400 font-semibold">Saldo Siap Ditarik</div>
            <div className="text-base font-extrabold text-emerald-400 tabular-nums">
              {loadingExtra && !walletSummary ? '...' : formatIDR(walletSummary?.availableBalance || 0)}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3 space-y-0.5">
            <div className="text-[11px] text-slate-400 font-semibold">Sedang Diproses</div>
            <div className="text-base font-extrabold text-amber-300 tabular-nums">
              {loadingExtra && !walletSummary ? '...' : formatIDR(walletSummary?.payoutPendingBalance || 0)}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Hasil penjualan toko masuk ke saldo setelah transaksi selesai. Pencairan ke rekening akan ditambahkan di tahap berikutnya.
        </p>
      </section>

      {/* Toko / Penjual Saya */}
      <section className="glass-card rounded-3xl p-5 border border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Store className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            <span>Toko / Penjual Saya</span>
          </h2>
          {sellerProfile && (
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                sellerProfile.status === 'approved'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : sellerProfile.status === 'pending'
                    ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
              }`}
            >
              {sellerProfile.status === 'approved'
                ? 'Toko Aktif'
                : sellerProfile.status === 'pending'
                  ? 'Menunggu Review'
                  : sellerProfile.status === 'rejected'
                    ? 'Ditolak'
                    : 'Disuspend'}
            </span>
          )}
        </div>

        {sellerError && (
          <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{sellerError}</span>
          </div>
        )}

        {sellerProfile?.status === 'approved' && !showSellerForm && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3.5 space-y-1">
              <div className="text-sm font-extrabold text-white">{sellerProfile.shopName}</div>
              <div className="text-xs text-slate-400">
                /{sellerProfile.shopSlug} • WA: {sellerProfile.waNumber}
              </div>
              {sellerProfile.description && (
                <p className="text-xs text-slate-300 pt-1">{sellerProfile.description}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/penjual"
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" aria-hidden="true" />
                <span>Buka Dashboard Penjual</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setShowSellerForm(true)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Edit Info
              </button>
            </div>
          </div>
        )}

        {sellerProfile?.status === 'pending' && !showSellerForm && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-100">
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold">Pengajuan toko &ldquo;{sellerProfile.shopName}&rdquo; sedang ditinjau Admin.</p>
                <p className="text-amber-100/80">Kamu akan mendapat notifikasi begitu toko disetujui.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSellerForm(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Ubah Data Pengajuan
            </button>
          </div>
        )}

        {sellerProfile?.status === 'rejected' && !showSellerForm && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3.5 space-y-1 text-xs text-rose-100">
              <p className="font-bold">Pengajuan toko ditolak</p>
              <p className="text-rose-200/90">
                Alasan: {sellerProfile.rejectionReason || 'Data toko perlu diperbaiki sebelum diajukan ulang.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSellerForm(true)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Perbaiki &amp; Ajukan Ulang Toko
            </button>
          </div>
        )}

        {sellerProfile?.status === 'suspended' && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3.5 space-y-1 text-xs text-rose-100">
            <p className="font-bold">Toko sedang disuspend oleh Admin</p>
            <p className="text-rose-200/90">
              {sellerProfile.rejectionReason || 'Hubungi Admin melalui menu Pesan untuk informasi lebih lanjut.'}
            </p>
          </div>
        )}

        {!sellerProfile && !showSellerForm && (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Punya produk digital Roblox untuk dijual? Ajukan pembukaan toko langsung dari akun ini (tanpa daftar ulang). Pengajuan akan direview Admin terlebih dahulu.
            </p>
            <button
              type="button"
              onClick={() => setShowSellerForm(true)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Store className="w-4 h-4" aria-hidden="true" />
              <span>Ajukan Buka Toko</span>
            </button>
          </div>
        )}

        {showSellerForm && sellerProfile?.status !== 'suspended' && (
          <form onSubmit={handleSellerSubmit} className="space-y-3 pt-1">
            <div className="space-y-1">
              <label htmlFor="shop-name" className="block text-xs font-bold text-slate-300">
                Nama Toko <span className="text-rose-400">*</span>
              </label>
              <input
                id="shop-name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Contoh: Toko Robux Raka"
                className="field-input"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="shop-slug" className="block text-xs font-bold text-slate-300">
                Slug Toko (huruf kecil, angka, tanda hubung)
              </label>
              <input
                id="shop-slug"
                type="text"
                autoCapitalize="none"
                spellCheck={false}
                value={shopSlug}
                onChange={(e) => setShopSlug(e.target.value)}
                placeholder={slugifyShopName(shopName) || 'toko-robux-raka'}
                className="field-input"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="shop-wa" className="block text-xs font-bold text-slate-300">
                  WhatsApp Toko <span className="text-rose-400">*</span>
                </label>
                <input
                  id="shop-wa"
                  type="tel"
                  required
                  value={shopWa}
                  onChange={(e) => setShopWa(e.target.value)}
                  placeholder="0812xxxx atau 62812xxxx"
                  className="field-input"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="shop-roblox" className="block text-xs font-bold text-slate-300">
                  Username Roblox (opsional)
                </label>
                <input
                  id="shop-roblox"
                  type="text"
                  value={shopRoblox}
                  onChange={(e) => setShopRoblox(e.target.value)}
                  placeholder="3-20 karakter"
                  className="field-input"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="shop-desc" className="block text-xs font-bold text-slate-300">
                Deskripsi Singkat Toko
              </label>
              <textarea
                id="shop-desc"
                rows={2}
                maxLength={500}
                value={shopDesc}
                onChange={(e) => setShopDesc(e.target.value)}
                placeholder="Ceritakan produk Roblox yang kamu jual..."
                className="field-input"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={sellerSubmitting}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
              >
                {sellerSubmitting
                  ? 'Mengirim...'
                  : sellerProfile?.status === 'approved'
                    ? 'Simpan Info Toko'
                    : sellerProfile?.status === 'rejected'
                      ? 'Ajukan Ulang Toko'
                      : 'Kirim Pengajuan Toko'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSellerForm(false);
                  setSellerError('');
                }}
                className="min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        )}
      </section>

      <form onSubmit={handleSaveProfile} className="glass-card rounded-3xl p-5 border border-slate-800 space-y-3.5">
        <h2 className="text-sm font-extrabold text-white">Edit Profil Pembeli</h2>
        {errorMsg && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl p-2.5">
            {errorMsg}
          </p>
        )}
        <ImageUploadField
          label="Foto Profil"
          helperText="JPG, PNG, atau WebP • Maks. 2 MB (otomatis tersimpan)"
          folder="avatars"
          shape="circle"
          value={editAvatar}
          accessToken={accessToken}
          onChange={saveAvatarImmediately}
        />
        <div className="space-y-1">
          <label htmlFor="edit-name" className="block text-xs font-bold text-slate-300">Nama Panggilan</label>
          <input id="edit-name" type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className="field-input" />
        </div>
        <div className="space-y-1">
          <label htmlFor="edit-roblox" className="block text-xs font-bold text-slate-300">Username Roblox</label>
          <input id="edit-roblox" type="text" value={editRoblox} onChange={(e) => setEditRoblox(e.target.value)} placeholder="3-20 karakter" className="field-input" />
        </div>
        <div className="space-y-1">
          <label htmlFor="edit-wa" className="block text-xs font-bold text-slate-300">Nomor WhatsApp</label>
          <input id="edit-wa" type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="0812xxxxxxxx" className="field-input" />
        </div>
        <button
          type="submit"
          disabled={savingProfile}
          className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
          <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil'}</span>
        </button>
      </form>

      <div className="flex flex-col gap-2">
        {profile.isAdmin && (
          <Link
            href="/admin"
            className="min-h-[46px] px-4 rounded-xl bg-indigo-950/60 border border-indigo-500/30 text-indigo-200 text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Masuk Panel Admin Toko</span>
          </Link>
        )}
        <button
          type="button"
          onClick={signOut}
          className="min-h-[46px] px-4 rounded-xl bg-rose-950/50 border border-rose-500/30 text-rose-300 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Keluar dari Akun</span>
        </button>
      </div>
    </div>
  );
}
