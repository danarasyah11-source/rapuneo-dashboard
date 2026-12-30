'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Heart,
  LogOut,
  PackageSearch,
  Save,
  ShieldCheck,
  ShoppingCart,
  UserCircle2,
} from 'lucide-react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';
import { useApp } from '@/components/AppContext';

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

  const [editName, setEditName] = useState('');
  const [editRoblox, setEditRoblox] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName || '');
      setEditRoblox(profile.robloxUsername || '');
      setEditPhone(profile.phoneOrWa || '');
    }
  }, [profile]);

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
        if (cleanRoblox && !/^[A-Za-z0-9_]{3,20}$/.test(cleanRoblox)) {
          setErrorMsg('Username Roblox harus 3-20 karakter huruf, angka, atau garis bawah.');
          setSubmitting(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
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
              displayName: displayName.trim() || email.trim().split('@')[0],
              robloxUsername: cleanRoblox,
              phoneOrWa: phoneOrWa.trim(),
            }),
          });
          await refreshBuyerData(data.session.access_token);
          showToast('Akun pembeli berhasil dibuat');
        } else {
          setInfoMsg(
            'Pendaftaran berhasil! Cek inbox email kamu untuk konfirmasi lalu masuk di tab Masuk.'
          );
          setMode('login');
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message || 'Email atau kata sandi salah.');
          return;
        }
        if (data.session?.access_token) {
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
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-emerald-500 flex items-center justify-center text-white shrink-0">
          <UserCircle2 className="w-8 h-8" aria-hidden="true" />
        </div>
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

      <form onSubmit={handleSaveProfile} className="glass-card rounded-3xl p-5 border border-slate-800 space-y-3">
        <h2 className="text-sm font-extrabold text-white">Edit Profil Pembeli</h2>
        {errorMsg && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl p-2.5">
            {errorMsg}
          </p>
        )}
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
