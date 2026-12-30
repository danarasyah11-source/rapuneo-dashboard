-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0001: Core Schema, Row Level Security (RLS), & Atomic RPCs
-- =============================================================================
-- Target: Supabase PostgreSQL
-- Mendukung 2 tipe fulfillment Roblox secara penuh:
--   1. auto_stock   : kode voucher / gift card / akun Roblox otomatis terbuka
--                     di /cek-pesanan SETELAH pembayaran terkonfirmasi server.
--   2. manual_queue : item trade / gift gamepass / top-up Robux (wajib
--                     roblox_username) masuk antrean admin SETELAH lunas.
-- Mendukung 2 mode pembayaran:
--   - auto_gateway  : webhook payment gateway otomatis (sandbox/production)
--   - manual_qris   : fallback QRIS statis + kode unik + verifikasi manual admin
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. ENUMS
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.fulfillment_type as enum ('auto_stock', 'manual_queue');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.digital_item_status as enum ('available', 'reserved', 'sold');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'pending_payment',      -- Menunggu pembayaran dari pembeli
    'paid_fulfilled',       -- auto_stock: Lunas & kode digital sudah terkunci/siap dibuka pembeli
    'paid_pending_admin',   -- manual_queue: Lunas & masuk antrean admin untuk trade/gift Roblox
    'paid_needs_review',    -- Lunas masuk, TAPI stok habis / bayar telat / butuh cek admin
    'completed',            -- Selesai penuh (dipakai saat admin menyelesaikan manual_queue/review)
    'cancelled',            -- Dibatalkan (reservasi stok sudah dilepas)
    'expired'               -- Lewat batas waktu bayar (reservasi stok sudah dilepas)
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_mode as enum ('auto_gateway', 'manual_qris');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('pending', 'paid', 'expired', 'failed', 'refunded');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. TABLES
-- -----------------------------------------------------------------------------

-- Allowlist akun Admin Supabase Auth
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

-- Pengaturan Toko (singleton id = 1)
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'RAPUNEO',
  wa_number text not null default '6281234567890' check (wa_number ~ '^62[0-9]{8,15}$'),
  qris_url text not null default '/qris.png',
  payment_mode public.payment_mode not null default 'auto_gateway',
  manual_instructions jsonb not null default '[]'::jsonb,
  store_open boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Kategori Produk Roblox
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(name) between 1 and 50),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Katalog Produk (Roblox)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  delivery_rules text not null default '' check (char_length(delivery_rules) <= 1000),
  delivery_eta text not null default 'Instan - 10 Menit' check (char_length(delivery_eta) <= 80),
  fulfillment_type public.fulfillment_type not null default 'auto_stock',
  requires_roblox_username boolean not null default false,
  price_idr bigint not null check (price_idr >= 0 and price_idr <= 999999999),
  manual_stock integer not null default 0 check (manual_stock >= 0 and manual_stock <= 999999),
  image_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_active
  on public.products (category_id, is_active);

-- Pesanan
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique check (order_code ~ '^RPN-[A-Z0-9]{6,12}$'),
  product_id uuid not null references public.products(id) on delete restrict,
  product_name_snapshot text not null,
  fulfillment_type_snapshot public.fulfillment_type not null,
  qty integer not null check (qty >= 1 and qty <= 100),
  unit_price_idr bigint not null check (unit_price_idr >= 0),
  unique_code integer not null default 0 check (unique_code >= 0 and unique_code <= 999),
  total_idr bigint not null check (total_idr >= 0),
  buyer_contact text not null check (char_length(buyer_contact) between 5 and 120),
  buyer_contact_normalized text not null,
  roblox_username text,
  payment_mode public.payment_mode not null default 'auto_gateway',
  payment_provider text not null default 'mock',
  status public.order_status not null default 'pending_payment',
  admin_note text not null default '',
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  fulfilled_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint chk_manual_queue_roblox_user check (
    fulfillment_type_snapshot <> 'manual_queue'
    or (roblox_username is not null and roblox_username ~ '^[A-Za-z0-9_]{3,20}$')
  )
);

create index if not exists idx_orders_status_created
  on public.orders (status, created_at desc);

create index if not exists idx_orders_lookup
  on public.orders (order_code, buyer_contact_normalized);

-- Stok Kode / Akun Digital (RAHASIA — tidak pernah terbuka ke anon/client publik!)
create table if not exists public.digital_items (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  secret_payload text not null check (char_length(secret_payload) between 1 and 2000),
  status public.digital_item_status not null default 'available',
  reserved_order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  sold_at timestamptz
);

create index if not exists idx_digital_items_available
  on public.digital_items (product_id, status, created_at asc);

create index if not exists idx_digital_items_order
  on public.digital_items (reserved_order_id);

-- Transaksi Payment Gateway / Manual
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null,
  provider_ref text,
  payment_url text,
  qr_string text,
  amount_idr bigint not null check (amount_idr >= 0),
  status public.payment_status not null default 'pending',
  raw_response_sanitized jsonb not null default '{}'::jsonb,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_payments_provider_ref
  on public.payments (provider, provider_ref)
  where provider_ref is not null;

create index if not exists idx_payments_order
  on public.payments (order_id, created_at desc);

-- Idempotency Log untuk Webhook Provider (mencegah kirim barang 2x)
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_key text not null,
  order_id uuid references public.orders(id) on delete set null,
  event_status text not null default '',
  payload_summary jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  unique (provider, event_key)
);

-- Log Audit / Insiden Fulfillment (bayar telat, stok habis saat lunas, nominal mismatch)
create table if not exists public.fulfillment_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  order_code text,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'error')),
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_fulfillment_logs_created
  on public.fulfillment_logs (created_at desc);

-- -----------------------------------------------------------------------------
-- 3. HELPER FUNCTION — ADMIN CHECK
-- -----------------------------------------------------------------------------
create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.user_id = auth.uid()
  );
$$;

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) — AKTIF DI SEMUA TABEL
-- -----------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.store_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.digital_items enable row level security;
alter table public.payments enable row level security;
alter table public.webhook_events enable row level security;
alter table public.fulfillment_logs enable row level security;

-- admin_users: user hanya boleh membaca baris miliknya sendiri
drop policy if exists "admin_users_select_self" on public.admin_users;
create policy "admin_users_select_self"
  on public.admin_users for select
  to authenticated
  using (user_id = auth.uid());

-- store_settings: baca publik (tanpa secret), ubah hanya admin
drop policy if exists "store_settings_public_read" on public.store_settings;
create policy "store_settings_public_read"
  on public.store_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "store_settings_admin_write" on public.store_settings;
create policy "store_settings_admin_write"
  on public.store_settings for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- categories: baca publik yang aktif, kelola hanya admin
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read"
  on public.categories for select
  to anon, authenticated
  using (is_active = true or public.is_admin_user());

drop policy if exists "categories_admin_write" on public.categories;
create policy "categories_admin_write"
  on public.categories for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- products: baca publik yang aktif, kelola hanya admin
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products for select
  to anon, authenticated
  using (is_active = true or public.is_admin_user());

drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write"
  on public.products for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- digital_items: TOLAK total untuk anon/pembeli; hanya admin (dan service_role bypass RLS)
drop policy if exists "digital_items_admin_only" on public.digital_items;
create policy "digital_items_admin_only"
  on public.digital_items for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- orders: TOLAK baca/tulis langsung untuk anon/pembeli; hanya admin (server RPC via service_role)
drop policy if exists "orders_admin_read" on public.orders;
create policy "orders_admin_read"
  on public.orders for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update"
  on public.orders for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- payments: admin only
drop policy if exists "payments_admin_read" on public.payments;
create policy "payments_admin_read"
  on public.payments for select
  to authenticated
  using (public.is_admin_user());

-- webhook_events: admin only
drop policy if exists "webhook_events_admin_read" on public.webhook_events;
create policy "webhook_events_admin_read"
  on public.webhook_events for select
  to authenticated
  using (public.is_admin_user());

-- fulfillment_logs: admin only
drop policy if exists "fulfillment_logs_admin_read" on public.fulfillment_logs;
create policy "fulfillment_logs_admin_read"
  on public.fulfillment_logs for select
  to authenticated
  using (public.is_admin_user());

-- -----------------------------------------------------------------------------
-- 5. PUBLIC CATALOG RPC (Aman: mengembalikan angka stok, BUKAN secret_payload!)
-- -----------------------------------------------------------------------------
create or replace function public.get_public_catalog()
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
  image_url text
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
    p.image_url
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.is_active = true and c.is_active = true
  order by c.sort_order asc, p.created_at desc;
$$;

revoke all on function public.get_public_catalog() from public;
grant execute on function public.get_public_catalog() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. ATOMIC SERVER-ONLY RPCs (HANYA boleh dipanggil oleh service_role server!)
-- -----------------------------------------------------------------------------

-- 6A. Buat pesanan + reservasi stok secara atomik
create or replace function public.create_order_atomic(
  p_order_code text,
  p_product_id uuid,
  p_qty integer,
  p_buyer_contact text,
  p_buyer_contact_normalized text,
  p_roblox_username text,
  p_payment_mode public.payment_mode,
  p_payment_provider text,
  p_unique_code integer,
  p_ttl_minutes integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store_open boolean;
  v_product public.products%rowtype;
  v_order_id uuid;
  v_total bigint;
  v_reserved_ids uuid[];
  v_expires_at timestamptz;
begin
  select store_open into v_store_open from public.store_settings where id = 1;
  if coalesce(v_store_open, true) = false then
    raise exception 'STORE_CLOSED';
  end if;

  if p_qty is null or p_qty < 1 or p_qty > 100 then
    raise exception 'INVALID_QTY';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and is_active = true
  for update;

  if not found then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if v_product.fulfillment_type = 'manual_queue' or v_product.requires_roblox_username then
    if p_roblox_username is null or p_roblox_username !~ '^[A-Za-z0-9_]{3,20}$' then
      raise exception 'ROBLOX_USERNAME_REQUIRED';
    end if;
  end if;

  v_total := (v_product.price_idr * p_qty) + greatest(0, least(999, coalesce(p_unique_code, 0)));
  v_expires_at := now() + make_interval(mins => greatest(5, least(1440, coalesce(p_ttl_minutes, 30))));

  -- Validasi stok sebelum membuat order
  if v_product.fulfillment_type = 'manual_queue' then
    if v_product.manual_stock < p_qty then
      raise exception 'INSUFFICIENT_STOCK';
    end if;
    update public.products
    set manual_stock = manual_stock - p_qty
    where id = v_product.id;
  else
    select array_agg(id) into v_reserved_ids
    from (
      select id
      from public.digital_items
      where product_id = v_product.id and status = 'available'
      order by created_at asc
      limit p_qty
      for update skip locked
    ) s;

    if coalesce(array_length(v_reserved_ids, 1), 0) < p_qty then
      raise exception 'INSUFFICIENT_STOCK';
    end if;
  end if;

  insert into public.orders (
    order_code,
    product_id,
    product_name_snapshot,
    fulfillment_type_snapshot,
    qty,
    unit_price_idr,
    unique_code,
    total_idr,
    buyer_contact,
    buyer_contact_normalized,
    roblox_username,
    payment_mode,
    payment_provider,
    status,
    expires_at
  ) values (
    upper(p_order_code),
    v_product.id,
    v_product.name,
    v_product.fulfillment_type,
    p_qty,
    v_product.price_idr,
    greatest(0, least(999, coalesce(p_unique_code, 0))),
    v_total,
    p_buyer_contact,
    p_buyer_contact_normalized,
    nullif(trim(coalesce(p_roblox_username, '')), ''),
    p_payment_mode,
    p_payment_provider,
    'pending_payment',
    v_expires_at
  )
  returning id into v_order_id;

  if v_product.fulfillment_type = 'auto_stock' then
    update public.digital_items
    set status = 'reserved', reserved_order_id = v_order_id
    where id = any(v_reserved_ids);
  end if;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_code', upper(p_order_code),
    'product_name', v_product.name,
    'fulfillment_type', v_product.fulfillment_type,
    'qty', p_qty,
    'unit_price_idr', v_product.price_idr,
    'unique_code', greatest(0, least(999, coalesce(p_unique_code, 0))),
    'total_idr', v_total,
    'status', 'pending_payment',
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.create_order_atomic(text, uuid, integer, text, text, text, public.payment_mode, text, integer, integer) from public, anon, authenticated;
grant execute on function public.create_order_atomic(text, uuid, integer, text, text, text, public.payment_mode, text, integer, integer) to service_role;

-- 6B. Konfirmasi pembayaran atomik & idempotent (dipakai webhook & verifikasi manual admin)
create or replace function public.confirm_order_payment_atomic(
  p_order_code text,
  p_provider text,
  p_event_key text,
  p_amount_idr bigint,
  p_provider_ref text default null,
  p_payload_summary jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
  v_order public.orders%rowtype;
  v_was_expired boolean := false;
  v_reserved_count integer := 0;
  v_needed integer := 0;
  v_extra_ids uuid[];
  v_product_stock integer := 0;
  v_next_status public.order_status;
begin
  -- 1. Kunci idempotency event terlebih dahulu
  insert into public.webhook_events (provider, event_key, event_status, payload_summary)
  values (p_provider, p_event_key, 'received', coalesce(p_payload_summary, '{}'::jsonb))
  on conflict (provider, event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object(
      'outcome', 'duplicate',
      'message', 'Webhook event sudah pernah diproses.'
    );
  end if;

  -- 2. Kunci baris pesanan
  select * into v_order
  from public.orders
  where order_code = upper(p_order_code)
  for update;

  if not found then
    insert into public.fulfillment_logs (order_code, event_type, severity, message, metadata)
    values (upper(p_order_code), 'ORDER_NOT_FOUND', 'error',
      'Webhook diterima untuk order_code yang tidak ditemukan.',
      jsonb_build_object('provider', p_provider, 'event_key', p_event_key, 'amount_idr', p_amount_idr));
    return jsonb_build_object('outcome', 'order_not_found');
  end if;

  update public.webhook_events set order_id = v_order.id where id = v_event_id;

  -- 3. Cegah pemrosesan ulang jika order sudah lunas/selesai/review
  if v_order.status in ('paid_fulfilled', 'paid_pending_admin', 'completed', 'paid_needs_review') then
    update public.webhook_events set event_status = 'already_paid' where id = v_event_id;
    insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
    values (v_order.id, v_order.order_code, 'DUPLICATE_PAID_EVENT', 'info',
      'Notifikasi lunas diterima ulang; status sebelumnya dipertahankan.',
      jsonb_build_object('provider', p_provider, 'current_status', v_order.status));
    return jsonb_build_object('outcome', 'already_paid', 'status', v_order.status);
  end if;

  -- 4. Validasi nominal wajib cocok persis
  if p_amount_idr <> v_order.total_idr then
    update public.webhook_events set event_status = 'amount_mismatch' where id = v_event_id;
    insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
    values (v_order.id, v_order.order_code, 'AMOUNT_MISMATCH', 'error',
      'Nominal pembayaran dari provider tidak cocok dengan total pesanan.',
      jsonb_build_object('expected', v_order.total_idr, 'received', p_amount_idr, 'provider', p_provider, 'provider_ref', p_provider_ref));
    return jsonb_build_object('outcome', 'amount_mismatch', 'expected', v_order.total_idr, 'received', p_amount_idr);
  end if;

  v_was_expired := (v_order.status in ('expired', 'cancelled'));

  -- 5. Fulfillment berdasarkan tipe produk
  if v_order.fulfillment_type_snapshot = 'auto_stock' then
    select count(*)::integer into v_reserved_count
    from public.digital_items
    where reserved_order_id = v_order.id and status = 'reserved';

    if v_reserved_count >= v_order.qty then
      -- Reservasi utuh -> tandai sold & buka kode digital
      update public.digital_items
      set status = 'sold', sold_at = now()
      where reserved_order_id = v_order.id and status = 'reserved';

      v_next_status := 'paid_fulfilled';
    else
      -- Kasus bayar telat / reservasi dilepas -> coba kunci stok baru secara atomik
      v_needed := v_order.qty - v_reserved_count;
      select array_agg(id) into v_extra_ids
      from (
        select id
        from public.digital_items
        where product_id = v_order.product_id and status = 'available'
        order by created_at asc
        limit v_needed
        for update skip locked
      ) s;

      if coalesce(array_length(v_extra_ids, 1), 0) = v_needed then
        update public.digital_items
        set status = 'sold', reserved_order_id = v_order.id, sold_at = now()
        where id = any(v_extra_ids) or (reserved_order_id = v_order.id and status = 'reserved');

        v_next_status := 'paid_fulfilled';
        insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
        values (v_order.id, v_order.order_code, 'LATE_PAYMENT_FULFILLED', 'warning',
          'Pembayaran masuk setelah kedaluwarsa/batal, namun stok masih tersedia dan berhasil dikunci.',
          jsonb_build_object('provider', p_provider, 'provider_ref', p_provider_ref));
      else
        -- KRITIS: Uang sudah masuk tetapi stok digital habis!
        v_next_status := 'paid_needs_review';
        insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
        values (v_order.id, v_order.order_code,
          case when v_was_expired then 'LATE_PAYMENT_OUT_OF_STOCK' else 'OUT_OF_STOCK_AFTER_PAYMENT' end,
          'error',
          'PEMBAYARAN MASUK TAPI STOK DIGITAL HABIS. Segera restock manual atau refund pembeli!',
          jsonb_build_object(
            'provider', p_provider,
            'provider_ref', p_provider_ref,
            'amount_idr', p_amount_idr,
            'qty_ordered', v_order.qty,
            'qty_reserved', v_reserved_count,
            'qty_available_extra', coalesce(array_length(v_extra_ids, 1), 0)
          ));
      end if;
    end if;
  else
    -- Tipe manual_queue (trade / gift Robux)
    if v_was_expired then
      select manual_stock into v_product_stock
      from public.products
      where id = v_order.product_id
      for update;

      if coalesce(v_product_stock, 0) >= v_order.qty then
        update public.products
        set manual_stock = manual_stock - v_order.qty
        where id = v_order.product_id;

        v_next_status := 'paid_pending_admin';
        insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
        values (v_order.id, v_order.order_code, 'LATE_PAYMENT_QUEUED', 'warning',
          'Pembayaran manual_queue masuk setelah expired, stok dikunci ulang & masuk antrean admin.',
          jsonb_build_object('provider', p_provider, 'provider_ref', p_provider_ref));
      else
        v_next_status := 'paid_needs_review';
        insert into public.fulfillment_logs (order_id, order_code, event_type, severity, message, metadata)
        values (v_order.id, v_order.order_code, 'LATE_PAYMENT_OUT_OF_STOCK', 'error',
          'PEMBAYARAN MASUK TAPI STOK MANUAL_QUEUE HABIS. Butuh review/refund admin.',
          jsonb_build_object('provider', p_provider, 'provider_ref', p_provider_ref, 'amount_idr', p_amount_idr));
      end if;
    else
      v_next_status := 'paid_pending_admin';
    end if;
  end if;

  update public.orders
  set
    status = v_next_status,
    paid_at = coalesce(paid_at, now()),
    fulfilled_at = case when v_next_status = 'paid_fulfilled' then now() else fulfilled_at end
  where id = v_order.id;

  update public.payments
  set
    status = 'paid',
    provider_ref = coalesce(p_provider_ref, provider_ref),
    paid_at = coalesce(paid_at, now()),
    raw_response_sanitized = raw_response_sanitized || coalesce(p_payload_summary, '{}'::jsonb)
  where order_id = v_order.id and status = 'pending';

  update public.webhook_events set event_status = v_next_status::text where id = v_event_id;

  return jsonb_build_object(
    'outcome', 'processed',
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_next_status,
    'needs_review', (v_next_status = 'paid_needs_review')
  );
end;
$$;

revoke all on function public.confirm_order_payment_atomic(text, text, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_order_payment_atomic(text, text, text, bigint, text, jsonb) to service_role;

-- 6C. Batalkan / Expired order + kembalikan stok reservasi secara atomik
create or replace function public.cancel_order_atomic(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_new_status not in ('cancelled', 'expired') then
    raise exception 'INVALID_CANCEL_STATUS';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if v_order.status <> 'pending_payment' then
    raise exception 'CANNOT_CANCEL_NON_PENDING';
  end if;

  if v_order.fulfillment_type_snapshot = 'auto_stock' then
    update public.digital_items
    set status = 'available', reserved_order_id = null
    where reserved_order_id = v_order.id and status = 'reserved';
  else
    update public.products
    set manual_stock = manual_stock + v_order.qty
    where id = v_order.product_id;
  end if;

  update public.orders
  set status = p_new_status, admin_note = coalesce(p_reason, admin_note)
  where id = v_order.id;

  update public.payments
  set status = case when p_new_status = 'expired' then 'expired'::public.payment_status else 'failed'::public.payment_status end
  where order_id = v_order.id and status = 'pending';

  return jsonb_build_object('order_id', v_order.id, 'status', p_new_status);
end;
$$;

revoke all on function public.cancel_order_atomic(uuid, public.order_status, text) from public, anon, authenticated;
grant execute on function public.cancel_order_atomic(uuid, public.order_status, text) to service_role;

-- Seed default settings row (id = 1)
insert into public.store_settings (id, store_name, wa_number, qris_url, payment_mode, store_open)
values (
  1,
  'RAPUNEO',
  '6281234567890',
  '/qris.png',
  'auto_gateway',
  true
)
on conflict (id) do nothing;
