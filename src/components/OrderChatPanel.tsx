'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, MessageSquare, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { getOrderChatRoleLabel, type OrderChatRole } from '@/lib/order-chat';

interface ChatMessage {
  id: string;
  senderRole: OrderChatRole;
  message: string;
  createdAt: string;
}

interface OrderChatPanelProps {
  orderId: string;
  orderCode: string;
  accessToken: string;
  viewerMode: OrderChatRole;
  onRead?: () => void;
}

export default function OrderChatPanel({
  orderId,
  orderCode,
  accessToken,
  viewerMode,
  onRead,
}: OrderChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [shopName, setShopName] = useState('RAPUNEO Official');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const onReadRef = useRef(onRead);

  useEffect(() => {
    onReadRef.current = onRead;
  }, [onRead]);

  const fetchMessages = useCallback(
    async (silent: boolean) => {
      if (!silent) setRefreshing(true);
      setErrorMsg('');
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/messages?as=${viewerMode}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        const json = (await res.json()) as {
          error?: string;
          order?: { shopName?: string };
          messages?: ChatMessage[];
        };
        if (!res.ok) {
          setErrorMsg(json.error || 'Gagal memuat chat pesanan.');
          return;
        }
        if (json.order?.shopName) setShopName(json.order.shopName);
        setMessages(Array.isArray(json.messages) ? json.messages : []);
        onReadRef.current?.();
      } catch {
        if (!silent) setErrorMsg('Koneksi bermasalah saat memuat chat.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderId, accessToken, viewerMode]
  );

  useEffect(() => {
    setLoading(true);
    fetchMessages(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        fetchMessages(true);
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [fetchMessages]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: text,
          asAdmin: viewerMode === 'admin',
        }),
      });
      const json = (await res.json()) as { error?: string; message?: ChatMessage };
      if (!res.ok || !json.message) {
        setErrorMsg(json.error || 'Gagal mengirim pesan.');
        return;
      }
      setMessages((prev) => [...prev, json.message!]);
      setDraft('');
    } catch {
      setErrorMsg('Koneksi bermasalah saat mengirim pesan.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-white truncate">
              Chat Pesanan #{orderCode}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              Toko: {shopName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fetchMessages(false)}
          disabled={refreshing}
          className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {viewerMode !== 'admin' && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Chat ini dipantau otomatis oleh Admin RAPUNEO demi keamanan transaksi.</span>
        </div>
      )}

      <div
        ref={listRef}
        className="space-y-2 max-h-64 overflow-y-auto pr-1"
        aria-live="polite"
      >
        {loading ? (
          <p className="text-xs text-slate-400 text-center py-4">Memuat percakapan...</p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">
            Belum ada pesan di pesanan ini. Mulai obrolan di bawah.
          </p>
        ) : (
          messages.map((m) => {
            const isMine = m.senderRole === viewerMode;
            const bubbleClass =
              m.senderRole === 'admin'
                ? 'bg-emerald-950/60 border-emerald-500/35'
                : m.senderRole === 'seller'
                  ? 'bg-indigo-950/60 border-indigo-500/35'
                  : 'bg-slate-900 border-slate-700/80';
            const badgeColor =
              m.senderRole === 'admin'
                ? 'text-emerald-300'
                : m.senderRole === 'seller'
                  ? 'text-indigo-300'
                  : 'text-slate-300';
            return (
              <div
                key={m.id}
                className={`p-3 rounded-xl border text-xs space-y-1 ${bubbleClass} ${
                  isMine ? 'ml-6' : 'mr-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={`font-bold ${badgeColor}`}>
                    {m.senderRole === 'seller' ? shopName : getOrderChatRoleLabel(m.senderRole)}
                  </span>
                  <span className="text-slate-400">
                    {new Date(m.createdAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                  {m.message}
                </p>
              </div>
            );
          })
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/35 p-2.5 flex items-center gap-2 text-xs text-rose-200"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={1000}
          placeholder={
            viewerMode === 'admin'
              ? 'Balas sebagai Admin RAPUNEO (Penengah)...'
              : viewerMode === 'seller'
                ? 'Tulis pesan untuk pembeli...'
                : 'Tulis pesan untuk penjual...'
          }
          className="field-input flex-1 min-w-0 !min-h-[44px]"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Kirim pesan"
          className={`min-w-[44px] min-h-[44px] px-3.5 rounded-xl disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition ${
            viewerMode === 'admin'
              ? 'bg-emerald-600 hover:bg-emerald-500'
              : 'bg-indigo-600 hover:bg-indigo-500'
          }`}
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Kirim</span>
        </button>
      </form>
      {draft.length > 800 && (
        <p className="text-[11px] text-slate-400 text-right tabular-nums">
          {draft.length}/1000 karakter
        </p>
      )}
    </div>
  );
}
