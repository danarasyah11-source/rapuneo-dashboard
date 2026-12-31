# Desain Upload Foto Produk, Foto Profil, & Pemolesan Tampilan Utama

Tanggal: 31 Desember 2026  
Ukuran pekerjaan: Perubahan menengah (1 bucket storage + 1 kolom DB + 1 endpoint upload + form edit foto produk/profil + pemolesan visual beranda)

## Tujuan & Alasan
Membuat katalog dan profil pengguna di `rapuneo.store` terlihat lebih menarik, terpercaya, dan profesional — dengan upload foto langsung dari galeri HP/laptop (tanpa perlu cari link gambar manual) serta memperindah tampilan beranda tanpa mengubah identitas warna gelap (`#090d16`, indigo `#6366f1`, emerald `#10b981`) maupun alur scroll yang sudah ada.

## Ruang Lingkup
- **Termasuk (Goals):**
  - **Penyimpanan Media Aman (Supabase Storage):**
    - Bucket publik `rapuneo-media` (khusus baca publik; upload/hapus hanya lewat server `service_role`).
    - Format diizinkan: `JPG`, `PNG`, `WebP` (cek MIME & magic bytes), ukuran maksimal **2 MB** per gambar.
  - **Foto Produk (Penjual & Admin):**
    - Bisa upload foto saat **tambah produk baru** maupun **ganti foto produk lama** (mis. **⭐Corrupted General⭐**) di `/penjual` dan `/admin`.
    - Kolom `products.image_url` yang sudah ada langsung dipakai dan otomatis tampil di beranda, **Pilihan Cepat**, dan halaman detail `/produk/[slug]`.
  - **Foto Profil Akun:**
    - Tambah kolom `buyer_profiles.avatar_url` (`text`, opsional).
    - Upload / ganti foto profil di halaman `/akun` (tampil bulat rapi di kartu profil dan menu samping).
    - Kompresi ringan opsional di sisi klien tidak diperlukan jika file <= 2 MB; tampilkan pesan jelas jika file terlalu besar atau format tidak didukung.
  - **Pemolesan Tampilan Utama (`CatalogClient.tsx` + `globals.css`):**
    - Ubah label internal `Mode: midtrans` menjadi bahasa ramah pembeli: **`QRIS Otomatis`** (atau **`QRIS Manual`**).
    - Perindah **banner sorotan atas** (gradasi glow halus, ikon besar dekoratif, hirarki tipografi lebih tajam, tombol CTA jelas).
    - Tambahkan **strip keunggulan singkat** (*QRIS Otomatis • Chat Dipantau Admin • Khusus Roblox*).
    - Perindah **kartu produk** & **Pilihan Cepat**: efek hover halus, tampilan *placeholder* berdesain khusus (gradasi + ikon kategori) saat produk belum punya foto, dan tampilan thumbnail tajam saat foto tersedia.
    - Pertahankan tema gelap `#090d16`, aksen indigo/emerald, mobile-first scroll tengah, serta tombol minimal 44px.
- **Tidak Termasuk (Non-Goals):**
  - Multi-foto / galeri slide per produk (cukup 1 foto utama per produk).
  - Crop editor interaktif rumit (cukup `object-cover` otomatis + preview sebelum simpan).
  - Lampiran gambar di chat pesanan.
- **Anti-Goals:**
  - Membuka izin upload langsung dari browser tanpa validasi server (`anon`/`authenticated` tidak boleh menulis langsung ke bucket).
  - Mengizinkan SVG / HTML / file non-gambar (mencegah XSS).

## Pendekatan yang Dipertimbangkan
1. **A. Supabase Storage (`rapuneo-media`) + API Upload Server `POST /api/upload` *(Dipilih)***
   - *Kelebihan:* terintegrasi dengan Supabase yang sudah dipakai, bisa upload langsung dari HP, URL permanen HTTPS, validasi ukuran & tipe file di server, tanpa biaya/akun layanan pihak ketiga baru.
2. **B. Input link gambar manual (`https://...`)**
   - *Kekurangan:* merepotkan pengguna HP (harus unggah gambar ke situs lain dulu) dan rawan link mati.
3. **C. Simpan gambar sebagai base64 di database PostgreSQL**
   - *Kekurangan:* memperberat database dan memperlambat loading katalog secara drastis.

## Rancangan Teknis
1. **Database & Storage (`supabase/migrations/0008_media_uploads.sql`):**
   - `alter table public.buyer_profiles add column if not exists avatar_url text;`
   - Buat bucket `rapuneo-media` (`public = true`, `file_size_limit = 2097152`, `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`).
   - Tidak ada policy write untuk `anon`/`authenticated`; semua upload melewati server API (`service_role`).
2. **Endpoint Upload (`POST /api/upload`):**
   - Wajib Bearer JWT (`requireBuyer`).
   - `multipart/form-data`: `file` + `folder` (`'avatars'` | `'products'`).
   - Jika `folder === 'products'`: wajib admin terdaftar (`admin_users`) **atau** penjual berstatus `approved` (`seller_profiles`).
   - Cek ukuran <= 2 MB & validasi magic bytes (`JPEG`, `PNG`, `WebP`) via helper murni `src/lib/media-validation.ts`.
   - Simpan ke `rapuneo-media/{folder}/{userId}/{uuid}.{ext}`, kembalikan `{ url }`.
3. **Update API Produk & Profil:**
   - `src/app/api/buyer/profile/route.ts`: terima/kembalikan `avatarUrl` (validasi kosong atau URL HTTPS/Supabase storage).
   - `src/app/api/seller/products/route.ts` & `src/app/api/admin/products/route.ts`: terima & kembalikan `imageUrl` / `image_url` di `GET`, `POST`, dan `PATCH`.
4. **Antarmuka:**
   - Komponen kecil `src/components/ImageUploadField.tsx` (tombol pilih dari galeri, preview gambar, loading spinner, pesan error ramah).
   - Pasang di `/akun` (foto profil + tampilkan avatar di `HeaderOverlays.tsx` menu samping), `/penjual` (tambah & ganti foto produk), dan `/admin` (tambah & ganti foto produk).
   - Poles `src/components/CatalogClient.tsx` & `src/app/globals.css`.

## Pengujian & Verifikasi
- Unit test `scripts/test-media-validation.mjs` (validasi magic bytes JPEG/PNG/WebP, tolak SVG/HTML/file > 2 MB, tolak URL berbahaya seperti `javascript:`).
- `npm run typecheck`, `npm run test:payments`, `npm run test:chat`, `npm run test:media`, `npm run build`.
- Deploy ke Vercel Production dan cek API `/api/catalog` + auth guard `POST /api/upload` (`401` tanpa login).
