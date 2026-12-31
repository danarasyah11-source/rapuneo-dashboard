# Desain Fitur Chat Pesanan (Pembeli ↔ Penjual, Terpantau Admin)

Tanggal: 31 Desember 2026  
Ukuran pekerjaan: Perubahan kecil-menengah (1 tabel baru, 1–3 endpoint API, 1 komponen chat dipakai ulang di 3 halaman)

## Tujuan & Alasan
Memungkinkan pembeli dan penjual saling berkoordinasi langsung di dalam `rapuneo.store` (misalnya soal pengiriman item Roblox, username, atau kendala transaksi) **tanpa keluar ke WA/aplikasi lain**, sementara Admin (`rapuneo@gmail.com`) otomatis bisa memantau seluruh percakapan dan ikut masuk membalas sebagai penengah jika ada masalah atau sengketa.

## Ruang Lingkup
- **Termasuk (Goals):**
  - Chat terhubung per **pesanan** (`order_id`), aktif setelah pesanan dibuat.
  - 3 peran pengirim jelas: `buyer` (Pembeli), `seller` (Penjual), dan `admin` (Mediator / Admin RAPUNEO).
  - **Admin (`rapuneo@gmail.com`) otomatis melihat semua ruang chat pesanan** (baik yang melibatkan toko resmi maupun penjual lain) dan bisa ikut mengirim pesan sebagai penengah.
  - Pembeli hanya bisa mengakses chat untuk pesanannya sendiri (`orders.buyer_user_id = auth.uid()`).
  - Penjual hanya bisa mengakses chat untuk pesanan produk miliknya (`orders.seller_id = auth.uid()`).
  - Notifikasi (`buyer_notifications`) otomatis dikirim saat ada pesan baru untuk pembeli.
  - Penanda pesan belum dibaca terpisah untuk pembeli, penjual, dan admin.
  - Tombol muat ulang / polling ringan (mis. setiap 10 detik saat panel chat terbuka) agar terasa responsif tanpa menambah infrastruktur berat.
  - Batas panjang pesan (1–1000 karakter) dan anti-XSS (render teks biasa, tanpa HTML).
- **Tidak Termasuk (Non-Goals):**
  - Chat sebelum membeli di halaman katalog/produk (menghindari spam dan transaksi di luar web).
  - Lampiran gambar/file atau pesan suara (cukup teks di tahap ini).
  - Penghapusan/pengeditan pesan oleh pembeli atau penjual (agar riwayat tetap utuh sebagai bukti jika terjadi sengketa).
- **Anti-Goals:**
  - Mencampur percakapan pembeli↔penjual ke chat CS umum (`support_messages`).
  - Membiarkan pengguna mana pun mengintip chat pesanan orang lain atau memalsukan peran `admin`.

## Pendekatan yang Dipertimbangkan
1. **A. Tabel khusus `order_messages` per Pesanan *(Dipilih)***  
   - Setiap pesanan punya ruang chat sendiri (`buyer`, `seller`, `admin`).  
   - *Kelebihan:* rapi, terstruktur per kode pesanan, mudah dipantau Admin sebagai bukti sengketa, dan tidak mengganggu chat CS yang sudah ada (`support_messages`).
2. **B. Chat bebas sebelum beli (halaman produk)**  
   - *Kekurangan:* rawan spam dan ajakan transfer di luar web sebelum pesanan tercatat.
3. **C. Menggabungkan ke `support_messages` (chat CS eksisting)**  
   - *Kekurangan:* struktur `support_messages` hanya mengenal `buyer`/`admin` dan 1 thread per user, sehingga chat antar penjual akan campur aduk dan sulit diaudit.

## Rancangan Teknis
1. **Migrasi Database (`supabase/migrations/0007_order_messages.sql`)**:
   - Tabel `public.order_messages`:
     - `id uuid primary key default gen_random_uuid()`
     - `order_id uuid not null references public.orders(id) on delete cascade`
     - `sender_user_id uuid not null references auth.users(id) on delete cascade`
     - `sender_role text not null check (sender_role in ('buyer', 'seller', 'admin'))`
     - `message text not null check (char_length(message) between 1 and 1000)`
     - `is_read_by_buyer boolean not null default false`
     - `is_read_by_seller boolean not null default false`
     - `is_read_by_admin boolean not null default false`
     - `created_at timestamptz not null default now()`
   - Index `(order_id, created_at asc)` untuk riwayat cepat & `(is_read_by_admin, created_at desc)` untuk pantauan admin.
   - RLS diaktifkan: semua tulis/baca lewat server API (`service_role`) dengan `revoke insert, update, delete, truncate from anon, authenticated`; `select` policy hanya mengizinkan pembeli pesanan, penjual pesanan, atau `public.is_admin_user()`.
2. **API Routes**:
   - `GET /api/orders/[orderId]/messages` — verifikasi Bearer token; cek apakah user adalah buyer pesanan, seller pesanan, atau admin; kembalikan pesan & metadata ringkas, sekaligus tandai terbaca sesuai peran.
   - `POST /api/orders/[orderId]/messages` — verifikasi peran dari data database (bukan dari body request!). Urutan penentuan peran otomatis bila akun merangkap: admin yang bukan pihak transaksi → `admin`; jika `orders.buyer_user_id === user.id` → `buyer`; jika `orders.seller_id === user.id` → `seller`; jika admin (bisa memilih mode `'admin'` untuk mediasi resmi). Kirim `buyer_notifications` saat penjual/admin membalas pembeli.
   - `GET /api/admin/order-chats` — khusus `requireAdmin`; menampilkan daftar seluruh pesanan yang memiliki pesan (beserta nama toko, kode pesanan, jumlah pesan belum dibaca admin, dan pesan terakhir) untuk tab pantau baru di `/admin`.
   - Ringkasan `unreadBuyerMessages` / `unreadSellerMessages` ditambahkan ke endpoint order eksisting (`GET /api/buyer/orders` & `GET /api/seller/orders`) agar tombol Chat menampilkan titik/angka pesan baru.
3. **Antarmuka (Komponen Bersama `src/components/OrderChatPanel.tsx`)**:
   - **Pembeli (`/cek-pesanan` → Pesanan Akun Saya):** tombol **"Chat Penjual"** di tiap kartu pesanan (dengan badge jumlah pesan belum dibaca).
   - **Penjual (`/penjual` → Pesanan Masuk):** tombol **"Chat Pembeli"** di tiap kartu pesanan (dengan badge jumlah pesan belum dibaca).
   - **Admin (`/admin` → tab baru "Pantau Chat"):** daftar semua percakapan Pembeli ↔ Penjual dari semua toko, lengkap dengan badge belum dibaca, filter sederhana (`Semua` / `Belum dibaca`), dan kotak balas dengan label **Admin RAPUNEO (Penengah)**.
   - Warna gelembung pesan mengikuti tema gelap RAPUNEO:
     - Pembeli: abu gelap (`slate`)
     - Penjual: biru/indigo (`indigo`)
     - Admin/Penengah: hijau (`emerald`) dengan label `Admin RAPUNEO`
   - Minimal tinggi tombol 44px, nyaman di layar HP.

## Keputusan yang Ditetapkan Builder
- Memakai **polling ringan 10 detik** saat panel chat terbuka + tombol **Muat Ulang** (lebih stabil di serverless Vercel dibanding menambah koneksi WebSocket baru).
- Pesan bersifat **append-only** (tidak ada tombol edit/hapus bagi pembeli/penjual) demi integritas bukti transaksi.
- Jika admin juga pemilik toko `RAPUNEO Official`, saat membalas dari `/penjual` label tampil sebagai **Penjual**, dan saat membalas dari `/admin` label tampil sebagai **Admin RAPUNEO**.

## Pengujian & Verifikasi
- Uji isolasi akses: pembeli A tidak bisa membaca/mengirim chat pesanan pembeli B (`403`).
- Uji anti-spoof: user tidak bisa mengirim `sender_role: 'admin'` dari body request.
- Uji pemantauan admin: `rapuneo@gmail.com` otomatis bisa melihat chat antara pembeli dan penjual mana pun di `/admin`.
- Uji `npm run typecheck`, `npm run test:payments`, `npm run build`, dan cek migrasi + Supabase advisors.
