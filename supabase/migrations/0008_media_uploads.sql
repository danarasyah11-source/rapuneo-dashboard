-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0008: Media Uploads (Product Photos & Profile Avatars)
-- =============================================================================

-- 1. Tambah kolom avatar_url pada profil pembeli
alter table public.buyer_profiles
  add column if not exists avatar_url text not null default ''
    check (avatar_url = '' or avatar_url ~* '^https://');

-- 2. Buat bucket publik rapuneo-media (maks. 2 MB, hanya JPG/PNG/WebP)
-- Upload/hapus hanya diizinkan dari server API (service_role) setelah validasi.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'rapuneo-media',
  'rapuneo-media',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Policy baca publik terbatas untuk bucket rapuneo-media (tanpa policy write untuk anon/authenticated)
drop policy if exists "rapuneo_media_public_read" on storage.objects;
create policy "rapuneo_media_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'rapuneo-media');
