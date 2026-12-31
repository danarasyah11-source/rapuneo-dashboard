import type { Metadata } from 'next';
import LegalPageShell, { type LegalSection } from '@/components/LegalPageShell';
import { LEGAL_META } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Kebijakan Refund & Pengembalian Dana | RAPUNEO',
  description:
    'Ketentuan kelayakan, batas waktu, prosedur pengajuan, dan jangka waktu pengembalian dana (refund) untuk transaksi di RAPUNEO.',
  alternates: {
    canonical: `${LEGAL_META.siteUrl}/kebijakan-refund`,
  },
};

const SECTIONS: LegalSection[] = [
  {
    title: 'Kondisi yang Memenuhi Syarat Refund',
    bullets: [
      'Pembayaran sudah terkonfirmasi lunas, namun stok produk habis atau pesanan tidak dapat dikirim oleh penjual.',
      'Kode digital/gift card terbukti tidak valid atau sudah terpakai sebelum diterima oleh pembeli (wajib disertai bukti yang jelas).',
      'Terjadi pembayaran ganda (double payment) pada kode pesanan yang sama dan telah terverifikasi di sistem pembayaran.',
      'Item yang dikirim berbeda secara jelas dari deskripsi produk pada saat pembelian.',
    ],
  },
  {
    title: 'Kondisi yang Tidak Dapat Di-refund',
    bullets: [
      'Kode digital/gift card valid yang sudah terbuka dan berhasil digunakan oleh pembeli.',
      'Kesalahan input Username Roblox atau kontak oleh pembeli yang menyebabkan item sudah terlanjur dikirim ke akun yang salah.',
      'Perubahan pikiran atau pembatalan sepihak setelah pesanan selesai dikirim sesuai deskripsi.',
      'Pelanggaran ketentuan layanan oleh pembeli atau pengajuan di luar batas waktu tanpa alasan yang dapat diverifikasi.',
    ],
  },
  {
    title: 'Batas Waktu & Cara Pengajuan',
    bullets: [
      'Ajukan keluhan atau permintaan refund maksimal 2×24 jam (48 jam) sejak status pesanan berubah menjadi lunas, terkirim, atau selesai.',
      'Sampaikan melalui fitur Chat Pesanan (terpantau admin), email ke rapuneo@gmail.com, atau WhatsApp resmi 0831-3139-3305.',
      'Sertakan Kode Pesanan (contoh: RPN-XXXXXXXX), penjelasan kendala, serta bukti pendukung berupa tangkapan layar transaksi atau kondisi produk.',
    ],
  },
  {
    title: 'Proses Verifikasi & Jangka Waktu Refund',
    bullets: [
      'Admin RAPUNEO akan memverifikasi log sistem pembayaran, status pengiriman, serta riwayat chat pesanan maksimal dalam 1×24 jam kerja.',
      'Setelah refund disetujui, pengembalian dana diproses dalam 1–3 hari kerja sesuai metode pembayaran yang digunakan (e-wallet, QRIS, atau transfer bank).',
      'Waktu dana masuk ke rekening/saldo pembeli juga dapat bergantung pada jam operasional penyedia pembayaran atau bank terkait.',
    ],
  },
  {
    title: 'Catatan Transaksi Mode Uji Coba (Sandbox)',
    paragraphs: [
      'Apabila pada waktu tertentu metode pembayaran di situs masih menggunakan mode uji coba (Sandbox), seluruh transaksi hanya merupakan simulasi teknis dan tidak melibatkan penarikan maupun pengembalian dana asli.',
    ],
  },
];

export default function KebijakanRefundPage() {
  return (
    <LegalPageShell
      activeHref="/kebijakan-refund"
      badge="Perlindungan Pembeli"
      title="Kebijakan Refund & Pengembalian Dana"
      intro="Kami berkomitmen menjaga transaksi produk digital Roblox di RAPUNEO tetap aman dan transparan. Berikut ketentuan lengkap apabila kamu mengalami kendala pesanan atau memerlukan pengembalian dana."
      sections={SECTIONS}
    />
  );
}
