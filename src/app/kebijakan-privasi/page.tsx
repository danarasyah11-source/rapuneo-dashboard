import type { Metadata } from 'next';
import LegalPageShell, { type LegalSection } from '@/components/LegalPageShell';
import { LEGAL_META } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi | RAPUNEO',
  description:
    'Penjelasan bagaimana RAPUNEO (rapuneo.store) mengumpulkan, menggunakan, melindungi, dan mengelola data pribadi pengguna.',
  alternates: {
    canonical: `${LEGAL_META.siteUrl}/kebijakan-privasi`,
  },
};

const SECTIONS: LegalSection[] = [
  {
    title: 'Data yang Kami Kumpulkan',
    bullets: [
      'Informasi akun: alamat email, nama tampilan, serta foto profil opsional yang kamu unggah.',
      'Informasi transaksi: kode pesanan, produk yang dibeli, nomor WhatsApp/kontak, Username Roblox untuk pengiriman, dan status pembayaran.',
      'Komunikasi: pesan pada fitur Chat Pesanan dan pesan bantuan CS agar admin dapat memantau serta menyelesaikan kendala.',
      'Informasi teknis dasar yang diperlukan untuk menjaga keamanan sesi masuk dan mencegah penyalahgunaan.',
    ],
  },
  {
    title: 'Tujuan Penggunaan Data',
    bullets: [
      'Memverifikasi akun pembeli dan menjaga keamanan akses ke riwayat pesanan.',
      'Memproses checkout, konfirmasi pembayaran, serta pengiriman produk digital otomatis maupun manual.',
      'Menghubungi pembeli terkait status pesanan, kendala stok, atau tindak lanjut pengembalian dana.',
      'Meningkatkan kualitas tampilan dan keamanan layanan rapuneo.store.',
    ],
  },
  {
    title: 'Pihak Ketiga & Pembayaran',
    paragraphs: [
      'RAPUNEO bekerja sama dengan penyedia infrastruktur tepercaya untuk autentikasi/penyimpanan data (Supabase), hosting aplikasi (Vercel), dan pemrosesan pembayaran (seperti Midtrans saat mode pembayaran otomatis aktif).',
      'RAPUNEO tidak menyimpan PIN, kata sandi rekening, nomor kartu, maupun kredensial aplikasi e-wallet/m-banking kamu. Kami juga tidak menjual atau memperdagangkan data pribadi pengguna kepada pihak ketiga.',
    ],
  },
  {
    title: 'Penyimpanan, Keamanan, dan Media',
    bullets: [
      'Komunikasi antara perangkat kamu dan server menggunakan koneksi terenkripsi (HTTPS).',
      'Akses ke data pesanan dan chat dibatasi hanya untuk pembeli terkait, penjual produk tersebut, dan admin resmi.',
      'Foto profil atau foto produk yang diunggah divalidasi format serta ukurannya (JPG/PNG/WebP maksimal 2 MB) sebelum disimpan. Jangan unggah foto yang memuat data rahasia seperti KTP, kode voucher pribadi, atau bukti sensitif lain.',
    ],
  },
  {
    title: 'Cookie & Penyimpanan Lokal Browser',
    paragraphs: [
      'Situs ini menggunakan penyimpanan lokal browser dan sesi autentikasi untuk menjaga status login, isi keranjang/preferensi tampilan, serta menyimpan pilihan penutupan tips beranda.',
    ],
  },
  {
    title: 'Hak Pengguna',
    bullets: [
      'Kamu dapat memperbarui nama tampilan, nomor WhatsApp, Username Roblox, dan foto profil kapan saja melalui halaman Akun.',
      'Kamu dapat mengajukan pertanyaan, koreksi data, atau permintaan penghapusan akun dengan menghubungi rapuneo@gmail.com atau WhatsApp resmi yang tercantum di bawah.',
    ],
  },
];

export default function KebijakanPrivasiPage() {
  return (
    <LegalPageShell
      activeHref="/kebijakan-privasi"
      badge="Privasi & Data"
      title="Kebijakan Privasi"
      intro="RAPUNEO menghargai privasi setiap pengguna. Halaman ini menjelaskan data apa saja yang dikumpulkan di rapuneo.store, bagaimana kami menggunakannya, serta cara kami menjaganya."
      sections={SECTIONS}
    />
  );
}
