-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0004: Double-Entry Escrow Wallets & Append-Only Ledger
-- =============================================================================
-- Menambahkan skema dompet (wallets), transaksi escrow (escrow_orders), dan
-- buku besar append-only (ledger_entries) lengkap dengan RLS read-only untuk
-- pemilik akun/admin, trigger immutability, covering index FK, dan akun sistem
-- IDR. Seluruh mutasi saldo WAJIB lewat backend/RPC server (service_role).
-- =============================================================================

-- 1. WALLETS: Menyimpan saldo ter-cache yang dikunci & dijaga CHECK constraint
-- Akun sistem (ESCROW, FEE, CLEARING) memakai owner_id = NULL.
create table if not exists public.wallets (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid null,
  wallet_type     varchar(32) not null check (wallet_type in (
                    'USER_AVAILABLE',      -- Saldo penjual yang siap ditarik
                    'USER_PAYOUT_PENDING', -- Saldo user yang sedang proses transfer ke bank
                    'PLATFORM_ESCROW',     -- Kolam dana escrow tertahan
                    'PLATFORM_FEE',        -- Pendapatan fee platform
                    'EXTERNAL_PAYIN',      -- Akun penyeimbang uang masuk (boleh negatif)
                    'EXTERNAL_PAYOUT'      -- Akun penyeimbang uang keluar
                  )),
  currency        char(3) not null default 'IDR',
  balance         bigint not null default 0,
  allow_negative  boolean not null default false,
  version         bigint not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Mencegah saldo user atau kolam escrow turun di bawah 0 di level database
  constraint chk_wallet_balance check (allow_negative = true or balance >= 0)
);

-- Partial unique index karena UNIQUE standar mengizinkan banyak nilai NULL (PG < 15)
create unique index if not exists uq_user_wallet
  on public.wallets (owner_id, wallet_type, currency)
  where owner_id is not null;

create unique index if not exists uq_system_wallet
  on public.wallets (wallet_type, currency)
  where owner_id is null;

drop trigger if exists trg_wallets_updated_at on public.wallets;
create trigger trg_wallets_updated_at
  before update on public.wallets
  for each row execute function public.set_updated_at();

-- 2. ESCROW_ORDERS: Status transaksi dan penjaga aturan bisnis order
create table if not exists public.escrow_orders (
  id                       uuid primary key default gen_random_uuid(),
  order_code               varchar(40) not null unique,
  buyer_id                 uuid not null,
  seller_id                uuid not null,
  gross_amount             bigint not null check (gross_amount > 0),
  fee_amount               bigint not null default 0 check (fee_amount >= 0),
  seller_net_amount        bigint not null check (seller_net_amount >= 0),
  currency                 char(3) not null default 'IDR',
  status                   varchar(24) not null default 'PENDING_PAYMENT' check (status in (
                             'PENDING_PAYMENT',
                             'FUNDED',
                             'DELIVERED',
                             'DISPUTED',
                             'RELEASED',
                             'REFUNDED',
                             'CANCELLED',
                             'EXPIRED'
                           )),
  payin_idempotency_key    varchar(128) unique,
  release_idempotency_key  varchar(128) unique,
  auto_release_at          timestamptz,
  released_at              timestamptz,
  refunded_at              timestamptz,
  version                  bigint not null default 0,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  constraint chk_distinct_parties check (buyer_id <> seller_id),
  constraint chk_amount_split     check (gross_amount = seller_net_amount + fee_amount)
);

create index if not exists idx_escrow_orders_status_autorelease
  on public.escrow_orders (status, auto_release_at)
  where status in ('FUNDED', 'DELIVERED');

create index if not exists idx_escrow_orders_buyer_id
  on public.escrow_orders (buyer_id, created_at desc);

create index if not exists idx_escrow_orders_seller_id
  on public.escrow_orders (seller_id, created_at desc);

drop trigger if exists trg_escrow_orders_updated_at on public.escrow_orders;
create trigger trg_escrow_orders_updated_at
  before update on public.escrow_orders
  for each row execute function public.set_updated_at();

-- 3. LEDGER_ENTRIES: Buku besar append-only (jangan UPDATE / DELETE)
create table if not exists public.ledger_entries (
  id               bigint generated always as identity primary key,
  journal_id       uuid not null,
  wallet_id        uuid not null references public.wallets(id),
  escrow_order_id  uuid null references public.escrow_orders(id),
  amount           bigint not null check (amount <> 0), -- (+) masuk, (-) keluar
  balance_after    bigint not null,
  entry_category   varchar(32) not null check (entry_category in (
                     'PAY_IN',
                     'ESCROW_RELEASE',
                     'PLATFORM_FEE',
                     'REFUND',
                     'PAYOUT_HOLD',
                     'PAYOUT_SETTLE',
                     'PAYOUT_REVERSAL',
                     'ADJUSTMENT'
                   )),
  idempotency_key  varchar(128) not null,
  leg_index        smallint not null check (leg_index >= 0),
  description      text,
  created_at       timestamptz not null default now(),

  -- Mencegah duplikasi retry untuk pasangan aksi & urutan leg yang sama
  constraint uq_ledger_idem_leg unique (idempotency_key, leg_index)
);

-- Jaring pengaman level DB: 1 order hanya bisa RELEASE ke penjual maksimal 1 kali
create unique index if not exists uq_escrow_release_once
  on public.ledger_entries (escrow_order_id)
  where escrow_order_id is not null
    and entry_category = 'ESCROW_RELEASE'
    and amount > 0;

-- 1 order hanya bisa REFUND penuh maksimal 1 kali
create unique index if not exists uq_escrow_refund_once
  on public.ledger_entries (escrow_order_id)
  where escrow_order_id is not null
    and entry_category = 'REFUND'
    and amount > 0;

create index if not exists idx_ledger_wallet_time
  on public.ledger_entries (wallet_id, created_at desc);

create index if not exists idx_ledger_journal
  on public.ledger_entries (journal_id);

-- Covering index non-partial untuk FK escrow_order_id
create index if not exists idx_ledger_escrow_order_id
  on public.ledger_entries (escrow_order_id);

-- Penjaga append-only di level database (blokir UPDATE & DELETE)
create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'LEDGER_ENTRIES_IS_APPEND_ONLY: % is not allowed on public.ledger_entries', tg_op;
end;
$$;

drop trigger if exists trg_ledger_entries_immutable on public.ledger_entries;
create trigger trg_ledger_entries_immutable
  before update or delete on public.ledger_entries
  for each row execute function public.prevent_ledger_mutation();

-- 4. ROW LEVEL SECURITY (RLS) & HAK AKSES DATA API
alter table public.wallets enable row level security;
alter table public.escrow_orders enable row level security;
alter table public.ledger_entries enable row level security;

-- Tutup akses tulis langsung dari role publik (mutasi hanya lewat server/service_role)
revoke insert, update, delete, truncate on public.wallets, public.escrow_orders, public.ledger_entries from anon, authenticated;

-- wallets: user hanya boleh membaca wallet miliknya sendiri; wallet sistem hanya admin
drop policy if exists "wallets_select_owner_or_admin" on public.wallets;
create policy "wallets_select_owner_or_admin"
  on public.wallets for select
  to authenticated
  using ((select auth.uid()) = owner_id or public.is_admin_user());

-- escrow_orders: hanya buyer, seller, atau admin yang boleh membaca
drop policy if exists "escrow_orders_select_party_or_admin" on public.escrow_orders;
create policy "escrow_orders_select_party_or_admin"
  on public.escrow_orders for select
  to authenticated
  using (
    (select auth.uid()) = buyer_id
    or (select auth.uid()) = seller_id
    or public.is_admin_user()
  );

-- ledger_entries: hanya pemilik wallet terkait atau admin yang boleh membaca
drop policy if exists "ledger_entries_select_owner_or_admin" on public.ledger_entries;
create policy "ledger_entries_select_owner_or_admin"
  on public.ledger_entries for select
  to authenticated
  using (
    public.is_admin_user()
    or exists (
      select 1
      from public.wallets w
      where w.id = wallet_id
        and w.owner_id = (select auth.uid())
    )
  );

-- 5. SEED AKUN SISTEM DEFAULT (IDR)
insert into public.wallets (owner_id, wallet_type, currency, balance, allow_negative)
values
  (null, 'PLATFORM_ESCROW', 'IDR', 0, false),
  (null, 'PLATFORM_FEE',    'IDR', 0, false),
  (null, 'EXTERNAL_PAYIN',  'IDR', 0, true),
  (null, 'EXTERNAL_PAYOUT', 'IDR', 0, false)
on conflict (wallet_type, currency) where owner_id is null do nothing;
