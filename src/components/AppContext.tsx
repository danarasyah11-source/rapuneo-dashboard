'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

export interface BuyerProfile {
  userId: string;
  email: string;
  displayName: string;
  robloxUsername: string;
  phoneOrWa: string;
  avatarUrl?: string;
  isAdmin?: boolean;
  sellerStatus?: 'pending' | 'approved' | 'rejected' | 'suspended' | null;
  shopName?: string;
}

export interface CartItem {
  productId: string;
  qty: number;
  robloxUsername: string;
  slug: string;
  name: string;
  categoryName: string;
  priceIdr: number;
  availableStock: number;
  fulfillmentType: 'auto_stock' | 'manual_queue';
  requiresRobloxUsername: boolean;
}

export interface BuyerNotification {
  id: string;
  orderId: string | null;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  senderRole: 'buyer' | 'admin';
  message: string;
  isReadByBuyer: boolean;
  createdAt: string;
}

export type ActiveOverlay = 'none' | 'menu' | 'region' | 'inbox' | 'notif' | 'cart';

interface AddToCartInput {
  productId: string;
  qty?: number;
  robloxUsername?: string;
}

interface AppContextValue {
  accessToken: string | null;
  profile: BuyerProfile | null;
  authLoading: boolean;
  waFallback: string;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  favoriteIds: Set<string>;
  toggleFavorite: (productId: string) => Promise<boolean>;
  cartItems: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  addToCart: (input: AddToCartInput) => Promise<boolean>;
  updateCartQty: (productId: string, qty: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  refreshCart: () => Promise<void>;
  notifications: BuyerNotification[];
  unreadNotifCount: number;
  markNotificationsRead: () => Promise<void>;
  messages: SupportMessage[];
  unreadMsgCount: number;
  sendSupportMessage: (text: string) => Promise<{ ok: boolean; error?: string }>;
  markMessagesRead: () => Promise<void>;
  refreshBuyerData: (tokenOverride?: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  activeOverlay: ActiveOverlay;
  openOverlay: (overlay: ActiveOverlay) => void;
  closeOverlay: () => void;
  showToast: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
  toast: { msg: string; tone: 'success' | 'warning' | 'error' } | null;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const waFallback = process.env.NEXT_PUBLIC_STORE_WA_FALLBACK || '6281234567890';

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<BuyerProfile | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [notifications, setNotifications] = useState<BuyerNotification[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [unreadMsgCount, setUnreadMsgCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('none');
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'warning' | 'error' } | null>(
    null
  );
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (msg: string, tone: 'success' | 'warning' | 'error' = 'success') => {
      setToast({ msg, tone });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 2400);
    },
    []
  );

  const clearBuyerState = useCallback(() => {
    setProfile(null);
    setFavoriteIds(new Set());
    setCartItems([]);
    setNotifications([]);
    setUnreadNotifCount(0);
    setMessages([]);
    setUnreadMsgCount(0);
  }, []);

  const refreshBuyerData = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : accessToken;
      if (!token) {
        clearBuyerState();
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };
      try {
        const [profRes, favRes, cartRes, notifRes, msgRes] = await Promise.all([
          fetch('/api/buyer/profile', { headers }),
          fetch('/api/buyer/favorites', { headers }),
          fetch('/api/buyer/cart', { headers }),
          fetch('/api/buyer/notifications', { headers }),
          fetch('/api/buyer/messages', { headers }),
        ]);

        if (profRes.status === 401) {
          clearBuyerState();
          return;
        }

        if (profRes.ok) {
          const j = (await profRes.json()) as { profile?: BuyerProfile };
          if (j.profile) setProfile(j.profile);
        }
        if (favRes.ok) {
          const j = (await favRes.json()) as { productIds?: string[] };
          setFavoriteIds(new Set(j.productIds || []));
        }
        if (cartRes.ok) {
          const j = (await cartRes.json()) as { items?: CartItem[] };
          setCartItems(j.items || []);
        }
        if (notifRes.ok) {
          const j = (await notifRes.json()) as {
            notifications?: BuyerNotification[];
            unreadCount?: number;
          };
          setNotifications(j.notifications || []);
          setUnreadNotifCount(j.unreadCount || 0);
        }
        if (msgRes.ok) {
          const j = (await msgRes.json()) as {
            messages?: SupportMessage[];
            unreadCount?: number;
          };
          setMessages(j.messages || []);
          setUnreadMsgCount(j.unreadCount || 0);
        }
      } catch {
        // Keep current UI state on transient network failure
      }
    },
    [accessToken, clearBuyerState]
  );

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const tok = data.session?.access_token || null;
      setAccessToken(tok);
      setAuthLoading(false);
      if (tok) {
        refreshBuyerData(tok);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const tok = session?.access_token || null;
      setAccessToken(tok);
      if (tok) {
        refreshBuyerData(tok);
      } else {
        clearBuyerState();
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  const toggleFavorite = useCallback(
    async (productId: string): Promise<boolean> => {
      if (!accessToken) {
        showToast('Masuk di tab Akun untuk menyimpan favorit', 'warning');
        return false;
      }
      try {
        const res = await fetch('/api/buyer/favorites', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ productId }),
        });
        if (!res.ok) {
          showToast('Gagal menyimpan favorit', 'error');
          return false;
        }
        const json = (await res.json()) as { favorited: boolean };
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          if (json.favorited) next.add(productId);
          else next.delete(productId);
          return next;
        });
        showToast(json.favorited ? 'Disimpan ke Favorit' : 'Dihapus dari Favorit');
        return json.favorited;
      } catch {
        showToast('Koneksi bermasalah', 'error');
        return false;
      }
    },
    [accessToken, showToast]
  );

  const refreshCart = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetch('/api/buyer/cart', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const j = (await res.json()) as { items?: CartItem[] };
        setCartItems(j.items || []);
      }
    } catch {
      // ignore
    }
  }, [accessToken]);

  const addToCart = useCallback(
    async ({ productId, qty = 1, robloxUsername }: AddToCartInput): Promise<boolean> => {
      if (!accessToken) {
        showToast('Masuk di tab Akun untuk memakai keranjang', 'warning');
        return false;
      }
      try {
        const res = await fetch('/api/buyer/cart', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ productId, qty, robloxUsername }),
        });
        const j = (await res.json()) as { items?: CartItem[]; error?: string };
        if (!res.ok) {
          showToast(j.error || 'Gagal menambah ke keranjang', 'error');
          return false;
        }
        setCartItems(j.items || []);
        showToast('Ditambahkan ke Keranjang');
        return true;
      } catch {
        showToast('Koneksi bermasalah', 'error');
        return false;
      }
    },
    [accessToken, showToast]
  );

  const updateCartQty = useCallback(
    async (productId: string, qty: number) => {
      if (!accessToken) return;
      if (qty <= 0) {
        try {
          const res = await fetch('/api/buyer/cart', {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ productId }),
          });
          if (res.ok) {
            const j = (await res.json()) as { items?: CartItem[] };
            setCartItems(j.items || []);
          }
        } catch {
          showToast('Gagal menghapus item', 'error');
        }
        return;
      }
      try {
        const res = await fetch('/api/buyer/cart', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ productId, qty }),
        });
        if (res.ok) {
          const j = (await res.json()) as { items?: CartItem[] };
          setCartItems(j.items || []);
        }
      } catch {
        showToast('Gagal mengubah jumlah', 'error');
      }
    },
    [accessToken, showToast]
  );

  const removeFromCart = useCallback(
    async (productId: string) => {
      await updateCartQty(productId, 0);
    },
    [updateCartQty]
  );

  const markNotificationsRead = useCallback(async () => {
    if (!accessToken || unreadNotifCount === 0) return;
    try {
      const res = await fetch('/api/buyer/notifications', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ all: true }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadNotifCount(0);
      }
    } catch {
      // ignore
    }
  }, [accessToken, unreadNotifCount]);

  const markMessagesRead = useCallback(async () => {
    if (!accessToken || unreadMsgCount === 0) return;
    try {
      const res = await fetch('/api/buyer/messages', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        setMessages((prev) => prev.map((m) => ({ ...m, isReadByBuyer: true })));
        setUnreadMsgCount(0);
      }
    } catch {
      // ignore
    }
  }, [accessToken, unreadMsgCount]);

  const sendSupportMessage = useCallback(
    async (text: string): Promise<{ ok: boolean; error?: string }> => {
      if (!accessToken) {
        return { ok: false, error: 'Masuk akun pembeli dulu untuk mengirim pesan.' };
      }
      try {
        const res = await fetch('/api/buyer/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ message: text }),
        });
        const j = (await res.json()) as { message?: SupportMessage; error?: string };
        if (!res.ok || !j.message) {
          return { ok: false, error: j.error || 'Gagal mengirim pesan.' };
        }
        setMessages((prev) => [...prev, j.message!]);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Koneksi bermasalah.' };
      }
    },
    [accessToken]
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    clearBuyerState();
    showToast('Berhasil keluar dari akun');
  }, [supabase, clearBuyerState, showToast]);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems]
  );
  const cartSubtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.priceIdr * item.qty, 0),
    [cartItems]
  );

  const openOverlay = useCallback((overlay: ActiveOverlay) => setActiveOverlay(overlay), []);
  const closeOverlay = useCallback(() => setActiveOverlay('none'), []);

  const value = useMemo<AppContextValue>(
    () => ({
      accessToken,
      profile,
      authLoading,
      waFallback,
      searchQuery,
      setSearchQuery,
      favoriteIds,
      toggleFavorite,
      cartItems,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQty,
      removeFromCart,
      refreshCart,
      notifications,
      unreadNotifCount,
      markNotificationsRead,
      messages,
      unreadMsgCount,
      sendSupportMessage,
      markMessagesRead,
      refreshBuyerData,
      signOut,
      activeOverlay,
      openOverlay,
      closeOverlay,
      showToast,
      toast,
    }),
    [
      accessToken,
      profile,
      authLoading,
      waFallback,
      searchQuery,
      favoriteIds,
      toggleFavorite,
      cartItems,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQty,
      removeFromCart,
      refreshCart,
      notifications,
      unreadNotifCount,
      markNotificationsRead,
      messages,
      unreadMsgCount,
      sendSupportMessage,
      markMessagesRead,
      refreshBuyerData,
      signOut,
      activeOverlay,
      openOverlay,
      closeOverlay,
      showToast,
      toast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
