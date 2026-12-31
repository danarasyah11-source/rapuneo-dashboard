-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0007: Order-Scoped Buyer-Seller Chat (Monitored by Admin)
-- =============================================================================

create table if not exists public.order_messages (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders(id) on delete cascade,
  sender_user_id    uuid not null references auth.users(id) on delete cascade,
  sender_role       text not null check (sender_role in ('buyer', 'seller', 'admin')),
  message           text not null check (char_length(btrim(message)) between 1 and 1000),
  is_read_by_buyer  boolean not null default false,
  is_read_by_seller boolean not null default false,
  is_read_by_admin  boolean not null default false,
  created_at        timestamptz not null default now()
);

create index if not exists idx_order_messages_order_time
  on public.order_messages (order_id, created_at asc);

create index if not exists idx_order_messages_unread_admin
  on public.order_messages (is_read_by_admin, created_at desc)
  where is_read_by_admin = false;

create index if not exists idx_order_messages_unread_buyer
  on public.order_messages (order_id)
  where is_read_by_buyer = false;

create index if not exists idx_order_messages_unread_seller
  on public.order_messages (order_id)
  where is_read_by_seller = false;

alter table public.order_messages enable row level security;

-- Semua operasi tulis/update dilakukan via server API (service_role) setelah cek JWT & peran.
revoke insert, update, delete, truncate on public.order_messages from anon, authenticated;

drop policy if exists "order_messages_select_participant_or_admin" on public.order_messages;
create policy "order_messages_select_participant_or_admin"
  on public.order_messages for select
  to authenticated
  using (
    public.is_admin_user()
    or exists (
      select 1
      from public.orders o
      where o.id = order_messages.order_id
        and (
          o.buyer_user_id = (select auth.uid())
          or o.seller_id = (select auth.uid())
        )
    )
  );
