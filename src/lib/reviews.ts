export interface ReviewSummary {
  avg: number;
  count: number;
}

export function canSellerMarkDelivered(status: string, fulfillmentType: string): boolean {
  return (
    fulfillmentType === 'manual_queue' &&
    (status === 'paid_pending_admin' || status === 'paid_needs_review')
  );
}

export function canBuyerConfirmOrder(status: string): boolean {
  return status === 'delivered';
}

export function canBuyerReviewOrder(status: string): boolean {
  return status === 'completed' || status === 'paid_fulfilled';
}

export function maskReviewerName(rawName: string | null | undefined): string {
  const clean = String(rawName || '').trim();
  if (!clean) return 'Pembeli';

  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  const trimmed = base.trim();
  if (trimmed.length <= 2) return `${trimmed[0] || 'P'}***`;
  if (trimmed.length <= 5) return `${trimmed.slice(0, 2)}***`;
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-1)}`;
}

export function validateReviewInput(input: {
  rating: unknown;
  comment?: unknown;
}): { ok: true; rating: number; comment: string } | { ok: false; error: string } {
  const numRating = Number(input.rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    return { ok: false, error: 'Pilih rating bintang antara 1 sampai 5.' };
  }
  const rawComment = typeof input.comment === 'string' ? input.comment : '';
  const trimmedComment = rawComment.trim();
  if (trimmedComment.length > 500) {
    return { ok: false, error: 'Komentar ulasan maksimal 500 karakter.' };
  }
  return { ok: true, rating: numRating, comment: trimmedComment };
}

export function computeRatingSummary(ratings: number[]): ReviewSummary {
  const valid = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);
  if (valid.length === 0) return { avg: 0, count: 0 };
  const sum = valid.reduce((acc, r) => acc + r, 0);
  return {
    avg: Math.round((sum / valid.length) * 10) / 10,
    count: valid.length,
  };
}

export function formatRatingScore(avg: number): string {
  return (Number.isFinite(avg) ? avg : 0).toFixed(1).replace('.', ',');
}
