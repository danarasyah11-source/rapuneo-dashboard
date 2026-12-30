# Setup Supabase — RAPUNEO Marketplace

1. Buat project baru di **https://supabase.com/dashboard** (sarankan 1 project terpisah untuk **Staging/Preview** dan 1 untuk **Production**).
2. Buka **SQL Editor** di dashboard Supabase (bisa langsung dari browser HP):
   - Jalankan seluruh isi `supabase/migrations/0001_init_marketplace.sql`.
   - Untuk uji coba Sandbox/Preview, jalankan juga `supabase/migrations/0002_seed_sandbox.sql` (jangan jalankan data dummy di Production).
3. Buat akun Admin di **Authentication → Users → Add user** (email + password atau Google OAuth).
4. Salin **UUID** user tersebut, lalu jalankan di SQL Editor:
   ```sql
   insert into public.admin_users (user_id, email)
   values ('UUID_ADMIN_KAMU', 'email-admin@contoh.com')
   on conflict (user_id) do nothing;
   ```
5. Ambil **Project URL**, **anon/publishable key**, dan **service_role key** dari **Project Settings → API**, lalu masukkan ke **Vercel Environment Variables** (pisahkan tab Preview vs Production).
   - **Jangan** pernah menaruh `service_role key` di variabel `NEXT_PUBLIC_` atau commit ke GitHub.
6. **Connection Pooler (Supavisor):**
   - App ini memakai `@supabase/supabase-js` (HTTPS REST/RPC) sehingga aman di serverless Vercel tanpa membuka koneksi TCP Postgres langsung.
   - Jika nanti menambah query Postgres langsung (`pg` / Drizzle / Prisma), gunakan **Supavisor Transaction Pooler** (port `6543`, parameter `?pgbouncer=true`) di variabel `DATABASE_URL` dan matikan prepared statements (`prepare: false`).
