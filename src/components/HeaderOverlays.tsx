'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  ExternalLink,
  FileText,
  Heart,
  Home,
  Lock,
  Mail,
  Minus,
  PackageSearch,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { formatIDR, sanitizeWaNumber } from '@/lib/format';
import { LEGAL_LINKS } from '@/lib/legal';

function useDialogSync(ref: React.RefObject<HTMLDialogElement | null>, open: boolean, onClose: () => void) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [ref, open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss for browsers without <dialog closedby="any"> (e.g. Safari)
    const handleClick = (event: MouseEvent) => {
      if ('closedBy' in HTMLDialogElement.prototype) return;
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };

    dialog.addEventListener('click', handleClick);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('click', handleClick);
    };
  }, [ref, onClose]);
}

export default function HeaderOverlays() {
  const router = useRouter();
  const {
    activeOverlay,
    closeOverlay,
    accessToken,
    profile,
    waFallback,
    cartItems,
    cartSubtotal,
    updateCartQty,
    removeFromCart,
    refreshCart,
    refreshBuyerData,
    notifications,
    markNotificationsRead,
    messages,
    sendSupportMessage,
    markMessagesRead,
    showToast,
  } = useApp();

  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const modalRef = useRef<HTMLDialogElement | null>(null);

  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [msgErr, setMsgErr] = useState('');

  const [checkoutContact, setCheckoutContact] = useState('');
  const [checkoutRoblox, setCheckoutRoblox] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutErr, setCheckoutErr] = useState('');

  const isMenuOpen = activeOverlay === 'menu';
  const isModalOpen = activeOverlay !== 'none' && activeOverlay !== 'menu';

  useDialogSync(drawerRef, isMenuOpen, () => {
    if (activeOverlay === 'menu') closeOverlay();
  });
  useDialogSync(modalRef, isModalOpen, () => {
    if (isModalOpen) closeOverlay();
  });

  useEffect(() => {
    if (activeOverlay === 'notif') {
      markNotificationsRead();
    } else if (activeOverlay === 'inbox') {
      markMessagesRead();
    } else if (activeOverlay === 'cart' && profile) {
      if (!checkoutContact) setCheckoutContact(profile.phoneOrWa || profile.email);
      if (!checkoutRoblox) setCheckoutRoblox(profile.robloxUsername || '');
    }
  }, [activeOverlay, markNotificationsRead, markMessagesRead, profile, checkoutContact, checkoutRoblox]);

  const needsRobloxInCart = cartItems.some(
    (item) => item.fulfillmentType === 'manual_queue' || item.requiresRobloxUsername
  );

  async function handleSendMsg(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = msgText.trim();
    if (!trimmed) return;
    setSendingMsg(true);
    setMsgErr('');
    const res = await sendSupportMessage(trimmed);
    setSendingMsg(false);
    if (!res.ok) {
      setMsgErr(res.error || 'Gagal mengirim pesan.');
      return;
    }
    setMsgText('');
    showToast('Pesan terkirim ke Admin');
  }

  async function handleCartCheckout(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCheckoutErr('');
    if (!accessToken) {
      closeOverlay();
      router.push('/akun');
      return;
    }
    if (checkoutContact.trim().length < 5) {
      setCheckoutErr('Masukkan nomor WhatsApp atau email aktif.');
      return;
    }
    if (needsRobloxInCart && !/^[A-Za-z0-9_]{3,20}$/.test(checkoutRoblox.trim())) {
      setCheckoutErr('Ada item yang wajib Username Roblox valid (3-20 karakter).');
      return;
    }
    setCheckingOut(true);
    try {
      const res = await fetch('/api/buyer/cart/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          buyerContact: checkoutContact.trim(),
          robloxUsername: checkoutRoblox.trim(),
        }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        error?: string;
        orders?: Array<{ orderCode: string }>;
        warnings?: string[];
      };
      if (!res.ok || !j.ok) {
        setCheckoutErr(j.error || 'Gagal membuat pesanan dari keranjang.');
        return;
      }
      await Promise.all([refreshCart(), refreshBuyerData()]);
      closeOverlay();
      const firstCode = j.orders?.[0]?.orderCode;
      showToast(
        firstCode
          ? `${j.orders?.length || 1} pesanan dibuat (#${firstCode})`
          : 'Pesanan berhasil dibuat'
      );
      if (j.warnings && j.warnings.length > 0) {
        showToast(j.warnings[0], 'warning');
      }
      router.push(firstCode ? `/cek-pesanan?order=${encodeURIComponent(firstCode)}` : '/cek-pesanan');
    } catch {
      setCheckoutErr('Koneksi bermasalah saat checkout.');
    } finally {
      setCheckingOut(false);
    }
  }

  const waHref = `https://wa.me/${sanitizeWaNumber(waFallback)}?text=${encodeURIComponent(
    'Halo Admin RAPUNEO, saya butuh bantuan seputar produk atau pesanan.'
  )}`;

  const modalTitle =
    activeOverlay === 'region'
      ? 'Wilayah & Mata Uang'
      : activeOverlay === 'inbox'
        ? 'Pesan & Bantuan CS'
        : activeOverlay === 'notif'
          ? 'Notifikasi Pesanan'
          : activeOverlay === 'cart'
            ? 'Keranjang Belanja'
            : '';

  return (
    <>
      {/* Left Navigation Drawer */}
      <dialog
        ref={drawerRef}
        className="rpn-drawer"
        aria-label="Menu navigasi RAPUNEO"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="h-full bg-[#0f172a] border-r border-slate-700/80 flex flex-col">
          <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {profile?.avatarUrl && (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  className="w-10 h-10 rounded-full object-cover border border-indigo-400/40 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-base font-extrabold text-white tracking-tight truncate">
                  {profile ? profile.displayName : 'RAPUNEO'}
                </div>
                <div className="text-xs text-emerald-400 font-semibold truncate">
                  {profile ? (profile.robloxUsername ? `@${profile.robloxUsername}` : 'RAPUNEO Member') : 'Roblox Digital Store'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={closeOverlay}
              aria-label="Tutup menu"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Menu samping" className="p-3 space-y-1.5 flex-1 overflow-y-auto">
            {[
              { href: '/', label: 'Beranda & Katalog', icon: Home },
              { href: '/favorit', label: 'Produk Favorit', icon: Heart },
              { href: '/cek-pesanan', label: 'Transaksi & Cek Pesanan', icon: PackageSearch },
              { href: '/akun', label: profile ? `Akun (${profile.displayName})` : 'Akun Pembeli (Daftar / Masuk)', icon: User },
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={closeOverlay}
                className="min-h-[46px] px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 flex items-center gap-3 text-sm font-bold text-slate-100"
              >
                <Icon className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </Link>
            ))}

            {profile?.sellerStatus === 'approved' && (
              <Link
                href="/penjual"
                onClick={closeOverlay}
                className="min-h-[46px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 flex items-center gap-3 text-sm font-bold text-emerald-200"
              >
                <Store className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Dashboard Penjual{profile.shopName ? ` (${profile.shopName})` : ''}
                </span>
              </Link>
            )}

            <div className="pt-3 mt-3 border-t border-slate-800 space-y-1.5">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 flex items-center justify-between text-sm font-bold text-emerald-300"
              >
                <span>Bantuan WhatsApp</span>
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <Link
                href="/admin"
                onClick={closeOverlay}
                className="min-h-[46px] px-3.5 rounded-xl bg-slate-900/60 hover:bg-slate-800 border border-slate-800 flex items-center gap-3 text-sm font-semibold text-slate-300"
              >
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <span>Panel Admin Toko</span>
              </Link>
            </div>

            <div className="pt-3 mt-3 border-t border-slate-800 space-y-1">
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Informasi &amp; Kebijakan
              </div>
              {LEGAL_LINKS.map((link) => {
                const Icon =
                  link.href === '/syarat-ketentuan'
                    ? FileText
                    : link.href === '/kebijakan-privasi'
                      ? Lock
                      : RotateCcw;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={closeOverlay}
                    className="min-h-[42px] px-3.5 rounded-xl hover:bg-slate-800/80 flex items-center gap-2.5 text-xs font-semibold text-slate-300 transition"
                  >
                    <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </dialog>

      {/* Bottom Sheet / Modal for Region, Inbox, Notif, Cart */}
      <dialog
        ref={modalRef}
        className="rpn-dialog"
        aria-labelledby="rpn-modal-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="bg-[#0f172a] border border-slate-700/90 rounded-t-3xl sm:rounded-3xl max-h-[82dvh] flex flex-col overflow-hidden shadow-2xl">
          <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
            <h2 id="rpn-modal-title" className="text-sm font-extrabold text-white flex items-center gap-2">
              {activeOverlay === 'inbox' && <Mail className="w-4 h-4 text-indigo-400" aria-hidden="true" />}
              {activeOverlay === 'notif' && <Bell className="w-4 h-4 text-emerald-400" aria-hidden="true" />}
              {activeOverlay === 'cart' && <ShoppingCart className="w-4 h-4 text-amber-400" aria-hidden="true" />}
              <span>{modalTitle}</span>
            </h2>
            <button
              type="button"
              onClick={closeOverlay}
              aria-label="Tutup panel"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 overflow-y-auto space-y-3 text-xs sm:text-sm">
            {activeOverlay === 'region' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1.5 text-slate-300">
                  <div className="font-bold text-white">Indonesia (Bahasa Indonesia)</div>
                  <p>Mata uang aktif: <strong className="text-emerald-400">IDR (Rupiah)</strong></p>
                  <p className="text-xs text-slate-400">
                    Semua harga di katalog, keranjang, dan verifikasi pembayaran server dihitung dalam Rupiah.
                  </p>
                </div>
              </div>
            )}

            {activeOverlay === 'notif' && (
              <>
                {!accessToken ? (
                  <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 text-center space-y-3">
                    <p className="text-slate-300">Masuk akun pembeli untuk melihat notifikasi status pesanan.</p>
                    <Link
                      href="/akun"
                      onClick={closeOverlay}
                      className="inline-flex min-h-[44px] items-center justify-center px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      Daftar / Masuk Akun
                    </Link>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-6 text-center text-slate-400">Belum ada notifikasi pesanan.</div>
                ) : (
                  <div className="space-y-2">
                    {notifications.map((n) => (
                      <div key={n.id} className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-1">
                        <div className="font-bold text-white">{n.title}</div>
                        <p className="text-xs text-slate-400">{n.body}</p>
                        <div className="text-xs text-slate-500">
                          {new Date(n.createdAt).toLocaleString('id-ID')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeOverlay === 'inbox' && (
              <div className="space-y-3">
                {!accessToken ? (
                  <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 text-center space-y-3">
                    <p className="text-slate-300">
                      Masuk akun pembeli untuk kirim pesan ke Admin, atau hubungi langsung via WhatsApp.
                    </p>
                    <div className="flex flex-wrap gap-2 justify-center">
                      <Link
                        href="/akun"
                        onClick={closeOverlay}
                        className="inline-flex min-h-[44px] items-center justify-center px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                      >
                        Daftar / Masuk
                      </Link>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        <span>Chat WhatsApp</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 max-h-[42dvh] overflow-y-auto pr-1">
                      {messages.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center text-slate-400 text-xs">
                          Belum ada percakapan. Tulis pertanyaanmu di bawah.
                        </div>
                      ) : (
                        messages.map((m) => (
                          <div
                            key={m.id}
                            className={`p-3 rounded-2xl border text-xs space-y-1 ${
                              m.senderRole === 'buyer'
                                ? 'bg-indigo-600/20 border-indigo-500/40 ml-6'
                                : 'bg-slate-950/80 border-slate-800 mr-6'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-slate-400">
                              <span className="font-bold text-slate-200">
                                {m.senderRole === 'buyer' ? 'Kamu' : 'Admin RAPUNEO'}
                              </span>
                              <span>{new Date(m.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                            <p className="text-slate-100 whitespace-pre-wrap">{m.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <form onSubmit={handleSendMsg} className="space-y-2">
                      {msgErr && <p className="text-xs text-rose-400">{msgErr}</p>}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={msgText}
                          onChange={(e) => setMsgText(e.target.value)}
                          placeholder="Tulis pesan untuk admin..."
                          className="field-input flex-1 min-w-0 !min-h-[44px]"
                        />
                        <button
                          type="submit"
                          disabled={sendingMsg || !msgText.trim()}
                          aria-label="Kirim pesan"
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Send className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            )}

            {activeOverlay === 'cart' && (
              <>
                {!accessToken ? (
                  <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 text-center space-y-3">
                    <p className="text-slate-300">Buat atau masuk akun pembeli untuk menyimpan keranjang &amp; checkout.</p>
                    <Link
                      href="/akun"
                      onClick={closeOverlay}
                      className="inline-flex min-h-[44px] items-center justify-center px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      Daftar / Masuk Akun
                    </Link>
                  </div>
                ) : cartItems.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 space-y-3">
                    <p>Keranjang belanja masih kosong.</p>
                    <Link
                      href="/"
                      onClick={closeOverlay}
                      className="inline-flex min-h-[44px] items-center justify-center px-4 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold"
                    >
                      Jelajahi Katalog
                    </Link>
                  </div>
                ) : (
                  <form onSubmit={handleCartCheckout} className="space-y-3">
                    <div className="space-y-2">
                      {cartItems.map((item) => (
                        <div
                          key={item.productId}
                          className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/produk/${item.slug}`}
                              onClick={closeOverlay}
                              className="block font-bold text-white truncate hover:text-indigo-300"
                            >
                              {item.name}
                            </Link>
                            <div className="text-xs text-emerald-400 font-bold tabular-nums">
                              {formatIDR(item.priceIdr)} • Stok {item.availableStock}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
                              onClick={() => updateCartQty(item.productId, item.qty - 1)}
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="w-6 text-center font-bold text-white tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              aria-label="Tambah jumlah"
                              onClick={() =>
                                updateCartQty(item.productId, Math.min(item.availableStock || 1, item.qty + 1))
                              }
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Hapus dari keranjang"
                              onClick={() => removeFromCart(item.productId)}
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-rose-950/60 text-rose-300 flex items-center justify-center cursor-pointer ml-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <div>
                        <label htmlFor="cart-contact" className="block text-xs font-bold text-slate-300 mb-1">
                          Kontak WhatsApp / Email
                        </label>
                        <input
                          id="cart-contact"
                          type="text"
                          required
                          value={checkoutContact}
                          onChange={(e) => setCheckoutContact(e.target.value)}
                          placeholder="0812xxxx / email@kamu.com"
                          className="field-input !min-h-[44px]"
                        />
                      </div>
                      {needsRobloxInCart && (
                        <div>
                          <label htmlFor="cart-roblox" className="block text-xs font-bold text-slate-300 mb-1">
                            Username Roblox (wajib untuk trade/top-up)
                          </label>
                          <input
                            id="cart-roblox"
                            type="text"
                            required
                            value={checkoutRoblox}
                            onChange={(e) => setCheckoutRoblox(e.target.value)}
                            placeholder="Contoh: RakaPlayerID"
                            className="field-input !min-h-[44px]"
                          />
                        </div>
                      )}
                    </div>

                    {checkoutErr && (
                      <p role="alert" className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl p-2.5">
                        {checkoutErr}
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                      <span className="text-slate-400 font-semibold">Subtotal</span>
                      <span className="text-base font-extrabold text-amber-300 tabular-nums">
                        {formatIDR(cartSubtotal)}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={checkingOut}
                      className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                    >
                      {checkingOut ? 'Memproses Pesanan...' : 'Checkout Keranjang'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
