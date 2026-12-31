import type { Metadata } from 'next';
import LegalPageShell, { type LegalSection } from '@/components/LegalPageShell';
import { LEGAL_META } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Syarat & Ketentuan | RAPUNEO',
  description:
    'Ketentuan penggunaan layanan, pemesanan, pembayaran, dan pengiriman produk digital Roblox di RAPUNEO (rapuneo.store).',
  alternates: {
    canonical: `${LEGAL_META.siteUrl}/syarat-ketentuan`,
  },
};

const SECTIONS: LegalSection[] = [
  {
    title: 'Ruang Lingkup Layanan',
    paragraphs: [
      'RAPUNEO (rapuneo.store) adalah marketplace produk digital khusus Roblox, seperti gift card, kode digital, gamepass, dan item in-game.',
      'RAPUNEO merupakan layanan independen dan tidak berafiliasi resmi, disponsori, atau disahkan oleh Roblox Corporation. Nama dan merek dagang Roblox adalah milik pemilik hak ciptanya masing-masing.',
    ],
  },
  {
    title: 'Akun Pengguna & Keamanan',
    bullets: [
      'Pembeli wajib menggunakan alamat email aktif yang telah diverifikasi untuk membuat pesanan dan melihat riwayat transaksi.',
      'Pengguna bertanggung jawab menjaga kerahasiaan kata sandi, akses email, dan data akun masing-masing.',
      'Pengguna dilarang membuat pesanan pada produk milik tokonya sendiri atau memanipulasi stok, harga, maupun sistem pembayaran.',
    ],
  },
  {
    title: 'Produk, Harga, dan Ketersediaan Stok',
    bullets: [
      'Seluruh harga yang tampil di katalog dihitung dalam Rupiah (IDR) dan diverifikasi ulang oleh server saat checkout.',
      'Produk terdiri dari pengiriman otomatis (kode digital) dan pengiriman manual (trade/gift in-game Roblox) sesuai keterangan masing-masing produk.',
      'Stok produk yang sedang menunggu pembayaran dikunci sementara hingga transaksi dibayar atau batas waktu pembayaran berakhir.',
    ],
  },
  {
    title: 'Pembayaran & Batas Waktu',
    bullets: [
      'Pembayaran dilakukan melalui metode yang aktif di halaman checkout, seperti QRIS otomatis melalui penyedia gerbang pembayaran resmi (Midtrans) atau QRIS manual jika diaktifkan oleh admin.',
      'Pesanan yang belum dibayar hingga melewati batas waktu akan otomatis kedaluwarsa dan stok dikembalikan ke katalog.',
      'Selama toko menampilkan penanda uji coba/Sandbox, transaksi hanya berupa simulasi dan tidak melibatkan perpindahan uang asli.',
    ],
  },
  {
    title: 'Pengiriman & Komunikasi Pesanan',
    bullets: [
      'Untuk produk kode otomatis, kode terbuka di halaman detail pesanan segera setelah pembayaran terkonfirmasi lunas.',
      'Untuk produk manual, penjual memproses pengiriman sesuai estimasi waktu pada halaman produk setelah status pembayaran lunas.',
      'Pembeli wajib mengisi Username Roblox dan kontak aktif secara benar. Koordinasi pengiriman dapat dilakukan lewat fitur Chat Pesanan yang otomatis dipantau admin untuk keamanan bersama.',
    ],
  },
  {
    title: 'Aktivitas yang Dilarang',
    bullets: [
      'Menggunakan identitas palsu, bukti pembayaran rekayasa, atau melakukan penyalahgunaan fitur pembayaran.',
      'Mengirimkan konten berbahaya, spam, atau penipuan melalui chat pesanan maupun unggahan foto.',
      'RAPUNEO berhak membatalkan pesanan atau menangguhkan akun yang melanggar ketentuan ini demi melindungi pembeli dan penjual lain.',
    ],
  },
  {
    title: 'Perubahan Ketentuan',
    paragraphs: [
      'RAPUNEO dapat memperbarui Syarat & Ketentuan ini sewaktu-waktu seiring pengembangan layanan atau penyesuaian aturan hukum dan mitra pembayaran. Tanggal pembaruan terakhir tercantum di bagian atas halaman ini.',
    ],
  },
];

export default function SyaratKetentuanPage() {
  return (
    <LegalPageShell
      activeHref="/syarat-ketentuan"
      badge="Ketentuan Layanan"
      title="Syarat & Ketentuan"
      intro="Dengan mengakses situs rapuneo.store, membuat akun, atau melakukan pembelian produk digital Roblox di RAPUNEO, kamu dianggap telah membaca dan menyetujui ketentuan berikut."
      sections={SECTIONS}
    />
  );
}
