-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0006: Unified Buyer/Seller Profiles, Ownership & Platform Fee
-- =============================================================================

-- 1. Seller Profiles (1 akun bisa menjadi Pembeli sekaligus Penjual setelah disetujui Admin)
create table if not exists public.seller_profiles (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  shop_name        text not null check (char_length(shop_name) between 2 and 60),
  shop_slug        text not null unique check (shop_slug ~ '^[a-z0-9-]+$'),
  description      text not null default '' check (char_length(description) <= 500),
  wa_number        text not null check (wa_number ~ '^62[0-9]{8,15}$'),
  roblox_username  text check (
                     roblox_username is null
                     or roblox_username = ''
                     or roblox_username ~ '^[A-Za-z0-9_]{3,20}$'
                   ),
  status           text not null default 'pending' check (
                     status in ('pending', 'approved', 'rejected', 'suspended')
                   ),
  rejection_reason text not null default '' check (char_length(rejection_reason) <= 300),
  approved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

drop trigger if exists trg_seller_profiles_updated_at on public.seller_profiles;
create trigger trg_seller_profiles_updated_at
  before update on public.seller_profiles
  for each row execute function public.set_updated_at();

alter table public.seller_profiles enable row level security;

revoke insert, update, delete, truncate on public.seller_profiles from anon, authenticated;

drop policy if exists "seller_profiles_select_own_or_admin" on public.seller_profiles;
create policy "seller_profiles_select_own_or_admin"
  on public.seller_profiles for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin_user());

-- 2. Tambah kepemilikan produk & pesanan ke penjual
alter table public.products
  add column if not exists seller_id uuid references auth.users(id) on delete set null;

create index if not exists idx_products_seller_id
  on public.products (seller_id);

alter table public.orders
  add column if not exists seller_id uuid references auth.users(id) on delete set null;

create index if not exists idx_orders_seller_id
  on public.orders (seller_id, created_at desc);

-- 3. Default platform fee (bps: 500 = 5%)
alter table public.store_settings
  add column if not exists platform_fee_bps integer not null default 500
    check (platform_fee_bps between 0 and 5000);

-- 4. Backfill opsional: bila admin staging ada di auth.users, jadikan pemilik produk sandbox eksisting
do $$
declare
  v_admin_id uuid := 'd39180af-8488-4e35-b5ef-7f2ec703715b';
begin
  if exists (select 1 from auth.users where id = v_admin_id) then
    insert into public.seller_profiles (
      user_id, shop_name, shop_slug, description, wa_number, status, approved_at
    ) values (
      v_admin_id,
      'RAPUNEO Official',
      'rapuneo-official',
      'Toko resmi RAPUNEO untuk produk digital Roblox.',
      '6281234567890',
      'approved',
      now()
    )
    on conflict (user_id) do nothing;

    update public.products
    set seller_id = v_admin_id
    where seller_id is null;
  end if;
end;
$$;

-- 5. Perbarui get_public_catalog() agar menyertakan seller_id & shop_name secara aman
drop function if exists public.get_public_catalog();

create function public.get_public_catalog()
returns table (
  id uuid,
  slug text,
  category_slug text,
  category_name text,
  name text,
  description text,
  delivery_rules text,
  delivery_eta text,
  fulfillment_type public.fulfillment_type,
  requires_roblox_username boolean,
  price_idr bigint,
  available_stock integer,
  image_url text,
  seller_id uuid,
  shop_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.slug,
    c.slug as category_slug,
    c.name as category_name,
    p.name,
    p.description,
    p.delivery_rules,
    p.delivery_eta,
    p.fulfillment_type,
    p.requires_roblox_username,
    p.price_idr,
    case
      when p.fulfillment_type = 'auto_stock' then (
        select count(*)::integer
        from public.digital_items di
        where di.product_id = p.id and di.status = 'available'
      )
      else p.manual_stock
    end as available_stock,
    p.image_url,
    p.seller_id,
    coalesce(sp.shop_name, 'RAPUNEO Official') as shop_name
  from public.products p
  join public.categories c on c.id = p.category_id
  left join public.seller_profiles sp on sp.user_id = p.seller_id and sp.status = 'approved'
  where p.is_active = true
    and c.is_active = true
    and (p.seller_id is null or sp.status = 'approved')
  order by c.sort_order asc, p.created_at desc;
$$;

revoke all on function public.get_public_catalog() from public;
grant execute on function public.get_public_catalog() to anon, authenticated, service_role;
