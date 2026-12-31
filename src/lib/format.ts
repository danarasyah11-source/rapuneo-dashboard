export function formatIDR(amount: number): string {
  const num = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function normalizeContact(raw: string): string {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits || trimmed;
}

export function sanitizeWaNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  if (/^62\d{8,15}$/.test(digits)) return digits;
  return '6281234567890';
}

export const ORDER_STATUS_META: Record<
  string,
  { label: string; badgeClass: string; description: string }
> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    description: 'Selesaikan pembayaran sesuai nominal agar pesanan diproses otomatis.',
  },
  paid_fulfilled: {
    label: 'Lunas • Kode Terbuka',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    description: 'Pembayaran terkonfirmasi server. Produk digital siap kamu salin di bawah.',
  },
  paid_pending_admin: {
    label: 'Lunas • Menunggu Pengiriman Penjual',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    description: 'Pembayaran sudah diterima otomatis. Pesanan kamu sedang menunggu pengiriman dari penjual.',
  },
  paid_needs_review: {
    label: 'Lunas • Perlu Verifikasi Admin',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    description: 'Pembayaran diterima, namun stok sedang diperiksa admin (restock atau refund).',
  },
  delivered: {
    label: 'Dikirim • Menunggu Konfirmasi',
    badgeClass: 'bg-sky-500/15 text-sky-200 border-sky-400/40',
    description: 'Penjual sudah mengirim pesananmu. Cek di dalam game Roblox lalu tekan Pesanan Diterima.',
  },
  completed: {
    label: 'Selesai',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    description: 'Pesanan sudah selesai dikirim dan dikonfirmasi.',
  },
  cancelled: {
    label: 'Dibatalkan',
    badgeClass: 'bg-slate-700/60 text-slate-300 border-slate-600/50',
    description: 'Pesanan dibatalkan dan reservasi stok telah dikembalikan.',
  },
  expired: {
    label: 'Kedaluwarsa',
    badgeClass: 'bg-slate-800 text-slate-400 border-slate-700',
    description: 'Batas waktu pembayaran berakhir. Jika kamu sudah terlanjur bayar, hubungi admin.',
  },
};

export function getOrderStatusMeta(status: string) {
  return (
    ORDER_STATUS_META[status] || {
      label: status || 'Tidak diketahui',
      badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
      description: '',
    }
  );
}
