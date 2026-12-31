# Desain Akun Pembeli & Penjual — RAPUNEO Marketplace

Tanggal: 2026-12-31  
Branch: `feat/marketplace-mvp`

## Tujuan
Menghubungkan peran **Pembeli** dan **Penjual** di atas skema `wallets`, `escrow_orders`, dan `ledger_entries` (migrasi `0004`–`0005`) tanpa memecah sistem login yang sudah ada.

## Pendekatan yang Dipertimbangkan
1. **Pilihan A (Dipilih): 1 akun = Pembeli sekaligus Penjual + persetujuan Admin**
   - Semua pengguna mendaftar 1x sebagai pembeli melalui Supabase Auth.
   - Pembeli dapat mengajukan buka toko dari `/akun`; status mulai dari `pending` dan harus disetujui Admin di `/admin`.
   - Setelah `approved`, penjual dapat mengakses `/penjual` untuk mengelola produk miliknya, stok kode digital miliknya, pesanan masuk, dan saldo dompet.
   - *Alasan dipilih*: paling sederhana untuk UX, mencegah toko spam/scam, serta cocok dengan aturan `buyer_id <> seller_id` pada `escrow_orders`.
2. **Pilihan B (Ditolak): Toko langsung aktif tanpa review Admin** — rawan akun spam/penipuan produk digital.
3. **Pilihan C (Ditolak): Akun Pembeli dan Penjual terpisah sejak daftar** — menyulitkan penjual yang juga ingin berbelanja dan menggandakan alur auth.

## Non-Goals (Tahap Ini)
- Transfer bank otomatis / pencairan dana keluar sungguhan.
- Upload dokumen KTP/KYC berat.
- Sistem rating/ulasan penjual.

## Batasan & Keamanan
- Seluruh tabel baru memakai **Row Level Security (RLS)** dengan `(select auth.uid())` dan `public.is_admin_user()`.
- Penjual **hanya** dapat melihat/mengubah produk, stok kode digital, dan pesanan yang dimiliki (`seller_id = auth.uid()`).
- Pengguna **tidak dapat** checkout produk dari tokonya sendiri (`buyer_id <> seller_id`).
- Mutasi saldo & status persetujuan toko dilakukan lewat server API terverifikasi (`service_role`).
- Default fee platform: `500` bps (`5%`) di `store_settings.platform_fee_bps`.

## Rancangan Perubahan
### 1. Database (`supabase/migrations/0006_seller_accounts.sql`)
- Tabel `public.seller_profiles` (`user_id` PK → `auth.users`, `shop_name`, `shop_slug` unique, `description`, `wa_number`, `roblox_username`, `status` enum check `'pending' | 'approved' | 'rejected' | 'suspended'`, `rejection_reason`, `approved_at`, `created_at`, `updated_at`).
- Tambah `public.products.seller_id uuid references auth.users(id) on delete set null` (+ index) dan backfill produk sandbox eksisting ke admin `d39180af-8488-4e35-b5ef-7f2ec703715b` bila tersedia.
- Tambah `public.store_settings.platform_fee_bps integer not null default 500 check (platform_fee_bps between 0 and 5000)`.
- Perbarui `public.get_public_catalog()` (atau RPC/query katalog) agar dapat menampilkan `seller_id` & `shop_name` bila dibutuhkan (tanpa membocorkan data rahasia).
- Tambah `public.orders.seller_id uuid references auth.users(id) on delete set null` (+ index) agar pesanan tersambung ke penjual dan tidak bisa dibeli sendiri.

### 2. Backend & API
- `src/lib/supabase/auth-seller.ts`: `getSellerProfile(userId)` & `requireApprovedSeller(request)`.
- `/api/seller/profile` (`GET`, `POST` ajukan/update pengajuan ulang).
- `/api/seller/products` (`GET`, `POST`, `PATCH` khusus produk milik `seller_id = user.id`).
- `/api/seller/digital-items` (`POST` khusus produk `auto_stock` milik `seller_id = user.id`).
- `/api/seller/orders` (`GET`, `POST` tandai selesai `manual_queue` milik `seller_id = user.id`).
- `/api/admin/sellers` (`GET`, `POST` aksi `approve` / `reject` / `suspend` + kirim notifikasi ke pemilik akun).
- Update `/api/checkout` & `/api/buyer/cart/checkout`: isi `orders.seller_id` dari `products.seller_id` dan tolak self-purchase (`buyer.userId === product.seller_id`).
- Update `/api/buyer/profile`: sertakan ringkasan `sellerStatus` (`null | 'pending' | 'approved' | 'rejected' | 'suspended'`) dan `shopName`.

### 3. UI
- `/akun` ([AccountClient.tsx](file:///home/antigravity/danarasyah11-source/rapuneo-dashboard/src/components/AccountClient.tsx)): kartu **Dompet & Saldo** (dari `/api/buyer/wallet`) dan kartu **Toko / Penjual Saya** (form Ajukan Buka Toko, status pending/rejected + ajukan ulang, atau tombol ke `/penjual` saat `approved`).
- `/penjual` (`src/app/penjual/page.tsx` + `src/components/SellerClient.tsx`): Dashboard Penjual mobile-first (Saldo Toko, Produk Saya + form tambah produk, Stok Kode, Pesanan Masuk).
- `/admin` ([AdminClient.tsx](file:///home/antigravity/danarasyah11-source/rapuneo-dashboard/src/components/AdminClient.tsx)): tab **Penjual** untuk review pengajuan (`Setujui`, `Tolak` dengan alasan, `Suspend`) serta ringkasan **Fee Platform** & **Dompet Sistem**.
- Menu drawer di [HeaderOverlays.tsx](file:///home/antigravity/danarasyah11-source/rapuneo-dashboard/src/components/HeaderOverlays.tsx): tambahkan tautan **Dashboard Penjual** saat `profile.sellerStatus === 'approved'`.
