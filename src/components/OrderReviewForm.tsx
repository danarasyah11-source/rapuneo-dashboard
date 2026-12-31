'use client';

import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, Send, Star } from 'lucide-react';

export interface SavedOrderReview {
  id: string;
  rating: number;
  comment: string;
  buyerDisplayName?: string;
  createdAt: string;
}

export function StarDisplay({ rating, size = 'sm' }: { rating: number; size?: 'xs' | 'sm' }) {
  const iconClass = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`Rating ${rating} dari 5 bintang`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${iconClass} ${
            n <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

interface OrderReviewFormProps {
  orderId: string;
  orderCode: string;
  accessToken: string;
  onSubmitted: (review: SavedOrderReview) => void;
  onCancel?: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat kurang',
  2: 'Kurang puas',
  3: 'Cukup baik',
  4: 'Puas',
  5: 'Sangat puas',
};

export default function OrderReviewForm({
  orderId,
  orderCode,
  accessToken,
  onSubmitted,
  onCancel,
}: OrderReviewFormProps) {
  const commentId = useId();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/buyer/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          orderId,
          rating,
          comment: comment.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        review?: SavedOrderReview;
      };
      if (!res.ok || !json.ok || !json.review) {
        setErrorMsg(json.error || 'Gagal mengirim ulasan.');
        return;
      }
      onSubmitted(json.review);
    } catch {
      setErrorMsg('Koneksi bermasalah saat mengirim ulasan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-slate-950/75 border border-amber-400/30 p-3.5 space-y-3"
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-white">
            Beri Rating Pesanan {orderCode}
          </span>
          <span className="text-[11px] font-semibold text-amber-300">
            {RATING_LABELS[rating] || ''}
          </span>
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Pilih rating bintang">
          {[1, 2, 3, 4, 5].map((value) => {
            const active = value <= rating;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={rating === value}
                aria-label={`${value} bintang — ${RATING_LABELS[value]}`}
                onClick={() => setRating(value)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-center cursor-pointer transition"
              >
                <Star
                  className={`w-5 h-5 transition ${
                    active ? 'text-amber-400 fill-amber-400' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor={commentId} className="block text-[11px] font-bold text-slate-300">
          Komentar singkat (opsional)
        </label>
        <textarea
          id={commentId}
          rows={2}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tulis pengalaman belanjamu (kecepatan kirim, keramahan penjual, dll.)..."
          className="field-input text-xs leading-relaxed"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 flex items-center gap-1.5 text-xs text-rose-200"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{submitting ? 'Mengirim...' : 'Kirim Rating'}</span>
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Nanti Saja
          </button>
        )}
      </div>
    </form>
  );
}
