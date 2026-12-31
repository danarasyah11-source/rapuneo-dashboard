-- 0009: Konfirmasi penerimaan pembeli ('delivered' -> 'completed') & Rating/Ulasan produk

-- 1. Tambah status 'delivered' pada enum order_status
alter type public.order_status add value if not exists 'delivered' after 'paid_pending_admin';

-- 2. Tambah kolom jejak pengiriman & konfirmasi pembeli pada tabel orders
alter table public.orders
  add column if not exists delivered_at timestamptz,
  add column if not exists auto_complete_at timestamptz,
  add column if not exists confirmed_by_buyer_at timestamptz;

-- 3. Tabel ulasan & rating pembeli (1 pesanan = maksimal 1 ulasan)
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  seller_id uuid references auth.users(id) on delete set null,
  buyer_user_id uuid not null references auth.users(id) on delete cascade,
  buyer_display_name text not null default 'Pembeli' check (char_length(buyer_display_name) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_reviews_product_time
  on public.product_reviews (product_id, created_at desc);

create index if not exists idx_product_reviews_seller
  on public.product_reviews (seller_id);

-- 4. Kunci akses: seluruh tulis & baca lewat server (service_role) agar user_id/data sensitif tidak terekspos
alter table public.product_reviews enable row level security;
revoke all on table public.product_reviews from public, anon, authenticated;
grant all on table public.product_reviews to service_role;
