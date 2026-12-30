-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0003: Buyer Accounts, Favorites, Cart, Notifications, Messages
--                 + Advisor Security/Performance Hardening
-- =============================================================================

-- 1. Harden existing helper & RLS lint findings from 0001
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop policy if exists "admin_users_select_self" on public.admin_users;
create policy "admin_users_select_self"
  on public.admin_users for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Covering indexes for foreign keys flagged by performance advisor
create index if not exists idx_orders_product_id
  on public.orders (product_id);

create index if not exists idx_fulfillment_logs_order_id
  on public.fulfillment_logs (order_id);

create index if not exists idx_webhook_events_order_id
  on public.webhook_events (order_id);

-- 2. Link orders optionally to authenticated buyer accounts
alter table public.orders
  add column if not exists buyer_user_id uuid references auth.users(id) on delete set null;

create index if not exists idx_orders_buyer_user_id
  on public.orders (buyer_user_id, created_at desc);

-- 3. Buyer Profiles
create table if not exists public.buyer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  roblox_username text check (
    roblox_username is null
    or roblox_username = ''
    or roblox_username ~ '^[A-Za-z0-9_]{3,20}$'
  ),
  phone_or_wa text not null default '' check (char_length(phone_or_wa) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_buyer_profiles_updated_at on public.buyer_profiles;
create trigger trg_buyer_profiles_updated_at
  before update on public.buyer_profiles
  for each row execute function public.set_updated_at();

alter table public.buyer_profiles enable row level security;

drop policy if exists "buyer_profiles_select" on public.buyer_profiles;
create policy "buyer_profiles_select"
  on public.buyer_profiles for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin_user());

drop policy if exists "buyer_profiles_insert" on public.buyer_profiles;
create policy "buyer_profiles_insert"
  on public.buyer_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "buyer_profiles_update" on public.buyer_profiles;
create policy "buyer_profiles_update"
  on public.buyer_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Buyer Favorites
create table if not exists public.buyer_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index if not exists idx_buyer_favorites_product_id
  on public.buyer_favorites (product_id);

alter table public.buyer_favorites enable row level security;

drop policy if exists "buyer_favorites_select" on public.buyer_favorites;
create policy "buyer_favorites_select"
  on public.buyer_favorites for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "buyer_favorites_insert" on public.buyer_favorites;
create policy "buyer_favorites_insert"
  on public.buyer_favorites for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "buyer_favorites_delete" on public.buyer_favorites;
create policy "buyer_favorites_delete"
  on public.buyer_favorites for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 5. Buyer Cart Items
create table if not exists public.buyer_cart_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  qty integer not null default 1 check (qty >= 1 and qty <= 100),
  roblox_username text check (
    roblox_username is null
    or roblox_username = ''
    or roblox_username ~ '^[A-Za-z0-9_]{3,20}$'
  ),
  updated_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index if not exists idx_buyer_cart_items_product_id
  on public.buyer_cart_items (product_id);

drop trigger if exists trg_buyer_cart_items_updated_at on public.buyer_cart_items;
create trigger trg_buyer_cart_items_updated_at
  before update on public.buyer_cart_items
  for each row execute function public.set_updated_at();

alter table public.buyer_cart_items enable row level security;

drop policy if exists "buyer_cart_items_select" on public.buyer_cart_items;
create policy "buyer_cart_items_select"
  on public.buyer_cart_items for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "buyer_cart_items_insert" on public.buyer_cart_items;
create policy "buyer_cart_items_insert"
  on public.buyer_cart_items for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "buyer_cart_items_update" on public.buyer_cart_items;
create policy "buyer_cart_items_update"
  on public.buyer_cart_items for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "buyer_cart_items_delete" on public.buyer_cart_items;
create policy "buyer_cart_items_delete"
  on public.buyer_cart_items for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Buyer Notifications
create table if not exists public.buyer_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 500),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_buyer_notifications_user_created
  on public.buyer_notifications (user_id, is_read, created_at desc);

create index if not exists idx_buyer_notifications_order_id
  on public.buyer_notifications (order_id);

alter table public.buyer_notifications enable row level security;

drop policy if exists "buyer_notifications_select" on public.buyer_notifications;
create policy "buyer_notifications_select"
  on public.buyer_notifications for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Updates to is_read happen through verified server API routes (/api/buyer/notifications)

-- 7. Support Messages (Buyer <-> Admin)
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('buyer', 'admin')),
  message text not null check (char_length(message) between 1 and 1000),
  is_read_by_buyer boolean not null default false,
  is_read_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_user_created
  on public.support_messages (user_id, created_at desc);

alter table public.support_messages enable row level security;

drop policy if exists "support_messages_select" on public.support_messages;
create policy "support_messages_select"
  on public.support_messages for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin_user());

drop policy if exists "support_messages_insert" on public.support_messages;
create policy "support_messages_insert"
  on public.support_messages for insert
  to authenticated
  with check (
    ((select auth.uid()) = user_id and sender_role = 'buyer')
    or (public.is_admin_user() and sender_role = 'admin')
  );

-- Updates to read flags happen through verified server API routes (/api/buyer/messages, /api/admin/messages)
