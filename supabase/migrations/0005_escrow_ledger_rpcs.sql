-- =============================================================================
-- RAPUNEO Digital Goods Marketplace (rapuneo.store)
-- Migration 0005: Atomic Double-Entry Escrow & Wallet RPCs (service_role only)
-- =============================================================================
-- Semua mutasi saldo dikunci dengan deterministic lock ordering (ORDER BY id)
-- untuk mencegah deadlock, wajib menjaga SUM(amount) = 0 per journal_id, dan
-- idempotent melalui idempotency_key. Seluruh fungsi HANYA boleh dieksekusi
-- oleh service_role server.
-- =============================================================================

-- Helper internal: buat/ambil wallet user secara idempotent
create or replace function public.ensure_user_wallet(
  p_owner_id    uuid,
  p_wallet_type varchar(32),
  p_currency    char(3) default 'IDR'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet_id uuid;
begin
  if p_owner_id is null then
    raise exception 'OWNER_ID_REQUIRED';
  end if;

  if p_wallet_type not in ('USER_AVAILABLE', 'USER_PAYOUT_PENDING') then
    raise exception 'INVALID_USER_WALLET_TYPE';
  end if;

  insert into public.wallets (owner_id, wallet_type, currency, balance, allow_negative)
  values (p_owner_id, p_wallet_type, upper(p_currency), 0, false)
  on conflict (owner_id, wallet_type, currency) where owner_id is not null do nothing;

  select id into v_wallet_id
  from public.wallets
  where owner_id = p_owner_id
    and wallet_type = p_wallet_type
    and currency = upper(p_currency);

  if v_wallet_id is null then
    raise exception 'WALLET_RESOLUTION_FAILED';
  end if;

  return v_wallet_id;
end;
$$;

revoke all on function public.ensure_user_wallet(uuid, varchar, char) from public, anon, authenticated;
grant execute on function public.ensure_user_wallet(uuid, varchar, char) to service_role;

-- 1. PAY-IN: EXTERNAL_PAYIN (-gross) -> PLATFORM_ESCROW (+gross)
create or replace function public.escrow_record_payin(
  p_order_id        uuid,
  p_idempotency_key varchar(128),
  p_amount          bigint,
  p_description     text default 'Escrow pay-in confirmed'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order         public.escrow_orders%rowtype;
  v_payin_id      uuid;
  v_escrow_id     uuid;
  v_journal_id    uuid := gen_random_uuid();
  v_payin_after   bigint;
  v_escrow_after  bigint;
begin
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  select * into v_order
  from public.escrow_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ESCROW_ORDER_NOT_FOUND';
  end if;

  -- Idempotency check (retry aman)
  if v_order.payin_idempotency_key = p_idempotency_key
     or exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object(
      'outcome', 'duplicate',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  if v_order.status <> 'PENDING_PAYMENT' then
    return jsonb_build_object(
      'outcome', 'invalid_state',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  if p_amount is distinct from v_order.gross_amount then
    return jsonb_build_object(
      'outcome', 'amount_mismatch',
      'expected', v_order.gross_amount,
      'received', p_amount
    );
  end if;

  select id into v_payin_id
  from public.wallets
  where owner_id is null and wallet_type = 'EXTERNAL_PAYIN' and currency = v_order.currency;

  select id into v_escrow_id
  from public.wallets
  where owner_id is null and wallet_type = 'PLATFORM_ESCROW' and currency = v_order.currency;

  if v_payin_id is null or v_escrow_id is null then
    raise exception 'SYSTEM_WALLETS_NOT_INITIALIZED';
  end if;

  -- Deadlock-free locking in deterministic UUID order
  perform 1
  from public.wallets
  where id in (v_payin_id, v_escrow_id)
  order by id
  for update;

  update public.wallets
  set balance = balance - v_order.gross_amount,
      version = version + 1
  where id = v_payin_id
  returning balance into v_payin_after;

  update public.wallets
  set balance = balance + v_order.gross_amount,
      version = version + 1
  where id = v_escrow_id
  returning balance into v_escrow_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values
    (v_journal_id, v_payin_id,  v_order.id, -v_order.gross_amount, v_payin_after,
     'PAY_IN', p_idempotency_key, 0, p_description),
    (v_journal_id, v_escrow_id, v_order.id,  v_order.gross_amount, v_escrow_after,
     'PAY_IN', p_idempotency_key, 1, p_description);

  update public.escrow_orders
  set status = 'FUNDED',
      payin_idempotency_key = p_idempotency_key,
      auto_release_at = coalesce(auto_release_at, now() + interval '48 hours'),
      version = version + 1
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'order_id', v_order.id,
    'status', 'FUNDED',
    'gross_amount', v_order.gross_amount
  );
end;
$$;

revoke all on function public.escrow_record_payin(uuid, varchar, bigint, text) from public, anon, authenticated;
grant execute on function public.escrow_record_payin(uuid, varchar, bigint, text) to service_role;

-- 2. RELEASE: PLATFORM_ESCROW (-gross) -> SELLER (+net) & PLATFORM_FEE (+fee)
create or replace function public.escrow_release_funds(
  p_order_id        uuid,
  p_idempotency_key varchar(128),
  p_description     text default 'Escrow released to seller'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order         public.escrow_orders%rowtype;
  v_escrow_id     uuid;
  v_fee_id        uuid;
  v_seller_id     uuid;
  v_journal_id    uuid := gen_random_uuid();
  v_escrow_after  bigint;
  v_seller_after  bigint;
  v_fee_after     bigint;
begin
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  select * into v_order
  from public.escrow_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ESCROW_ORDER_NOT_FOUND';
  end if;

  if v_order.release_idempotency_key = p_idempotency_key
     or exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object(
      'outcome', 'duplicate',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  if v_order.status not in ('FUNDED', 'DELIVERED') then
    return jsonb_build_object(
      'outcome', 'invalid_state',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  v_seller_id := public.ensure_user_wallet(v_order.seller_id, 'USER_AVAILABLE', v_order.currency);

  select id into v_escrow_id
  from public.wallets
  where owner_id is null and wallet_type = 'PLATFORM_ESCROW' and currency = v_order.currency;

  select id into v_fee_id
  from public.wallets
  where owner_id is null and wallet_type = 'PLATFORM_FEE' and currency = v_order.currency;

  if v_escrow_id is null or v_fee_id is null then
    raise exception 'SYSTEM_WALLETS_NOT_INITIALIZED';
  end if;

  -- Deadlock-free locking in deterministic UUID order
  perform 1
  from public.wallets
  where id in (v_escrow_id, v_seller_id, v_fee_id)
  order by id
  for update;

  update public.wallets
  set balance = balance - v_order.gross_amount,
      version = version + 1
  where id = v_escrow_id
  returning balance into v_escrow_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values (
    v_journal_id, v_escrow_id, v_order.id, -v_order.gross_amount, v_escrow_after,
    'ESCROW_RELEASE', p_idempotency_key, 0, p_description
  );

  if v_order.seller_net_amount > 0 then
    update public.wallets
    set balance = balance + v_order.seller_net_amount,
        version = version + 1
    where id = v_seller_id
    returning balance into v_seller_after;

    insert into public.ledger_entries (
      journal_id, wallet_id, escrow_order_id, amount, balance_after,
      entry_category, idempotency_key, leg_index, description
    ) values (
      v_journal_id, v_seller_id, v_order.id, v_order.seller_net_amount, v_seller_after,
      'ESCROW_RELEASE', p_idempotency_key, 1, p_description
    );
  end if;

  if v_order.fee_amount > 0 then
    update public.wallets
    set balance = balance + v_order.fee_amount,
        version = version + 1
    where id = v_fee_id
    returning balance into v_fee_after;

    insert into public.ledger_entries (
      journal_id, wallet_id, escrow_order_id, amount, balance_after,
      entry_category, idempotency_key, leg_index, description
    ) values (
      v_journal_id, v_fee_id, v_order.id, v_order.fee_amount, v_fee_after,
      'PLATFORM_FEE', p_idempotency_key, 2, p_description
    );
  end if;

  update public.escrow_orders
  set status = 'RELEASED',
      release_idempotency_key = p_idempotency_key,
      released_at = now(),
      version = version + 1
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'order_id', v_order.id,
    'status', 'RELEASED',
    'seller_net_amount', v_order.seller_net_amount,
    'fee_amount', v_order.fee_amount
  );
end;
$$;

revoke all on function public.escrow_release_funds(uuid, varchar, text) from public, anon, authenticated;
grant execute on function public.escrow_release_funds(uuid, varchar, text) to service_role;

-- 3. REFUND: PLATFORM_ESCROW (-gross) -> BUYER USER_AVAILABLE (+gross)
create or replace function public.escrow_refund_order(
  p_order_id        uuid,
  p_idempotency_key varchar(128),
  p_description     text default 'Escrow refunded to buyer'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order         public.escrow_orders%rowtype;
  v_escrow_id     uuid;
  v_buyer_id      uuid;
  v_journal_id    uuid := gen_random_uuid();
  v_escrow_after  bigint;
  v_buyer_after   bigint;
begin
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  select * into v_order
  from public.escrow_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'ESCROW_ORDER_NOT_FOUND';
  end if;

  if exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object(
      'outcome', 'duplicate',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  if v_order.status not in ('FUNDED', 'DELIVERED', 'DISPUTED') then
    return jsonb_build_object(
      'outcome', 'invalid_state',
      'order_id', v_order.id,
      'status', v_order.status
    );
  end if;

  v_buyer_id := public.ensure_user_wallet(v_order.buyer_id, 'USER_AVAILABLE', v_order.currency);

  select id into v_escrow_id
  from public.wallets
  where owner_id is null and wallet_type = 'PLATFORM_ESCROW' and currency = v_order.currency;

  if v_escrow_id is null then
    raise exception 'SYSTEM_WALLETS_NOT_INITIALIZED';
  end if;

  perform 1
  from public.wallets
  where id in (v_escrow_id, v_buyer_id)
  order by id
  for update;

  update public.wallets
  set balance = balance - v_order.gross_amount,
      version = version + 1
  where id = v_escrow_id
  returning balance into v_escrow_after;

  update public.wallets
  set balance = balance + v_order.gross_amount,
      version = version + 1
  where id = v_buyer_id
  returning balance into v_buyer_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values
    (v_journal_id, v_escrow_id, v_order.id, -v_order.gross_amount, v_escrow_after,
     'REFUND', p_idempotency_key, 0, p_description),
    (v_journal_id, v_buyer_id,  v_order.id,  v_order.gross_amount, v_buyer_after,
     'REFUND', p_idempotency_key, 1, p_description);

  update public.escrow_orders
  set status = 'REFUNDED',
      refunded_at = now(),
      version = version + 1
  where id = v_order.id;

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'order_id', v_order.id,
    'status', 'REFUNDED',
    'refunded_amount', v_order.gross_amount
  );
end;
$$;

revoke all on function public.escrow_refund_order(uuid, varchar, text) from public, anon, authenticated;
grant execute on function public.escrow_refund_order(uuid, varchar, text) to service_role;

-- 4. PAYOUT HOLD: USER_AVAILABLE (-amount) -> USER_PAYOUT_PENDING (+amount)
create or replace function public.wallet_request_payout(
  p_owner_id        uuid,
  p_amount          bigint,
  p_currency        char(3),
  p_idempotency_key varchar(128),
  p_description     text default 'Payout requested'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avail_id      uuid;
  v_pending_id    uuid;
  v_avail_bal     bigint;
  v_avail_after   bigint;
  v_pending_after bigint;
  v_journal_id    uuid := gen_random_uuid();
  v_cur           char(3) := upper(coalesce(p_currency, 'IDR'));
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_PAYOUT_AMOUNT';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  if exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  v_avail_id := public.ensure_user_wallet(p_owner_id, 'USER_AVAILABLE', v_cur);
  v_pending_id := public.ensure_user_wallet(p_owner_id, 'USER_PAYOUT_PENDING', v_cur);

  perform 1
  from public.wallets
  where id in (v_avail_id, v_pending_id)
  order by id
  for update;

  select balance into v_avail_bal from public.wallets where id = v_avail_id;
  if v_avail_bal < p_amount then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;

  update public.wallets
  set balance = balance - p_amount,
      version = version + 1
  where id = v_avail_id
  returning balance into v_avail_after;

  update public.wallets
  set balance = balance + p_amount,
      version = version + 1
  where id = v_pending_id
  returning balance into v_pending_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values
    (v_journal_id, v_avail_id,   null, -p_amount, v_avail_after,
     'PAYOUT_HOLD', p_idempotency_key, 0, p_description),
    (v_journal_id, v_pending_id, null,  p_amount, v_pending_after,
     'PAYOUT_HOLD', p_idempotency_key, 1, p_description);

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'amount', p_amount,
    'available_after', v_avail_after,
    'payout_pending_after', v_pending_after
  );
end;
$$;

revoke all on function public.wallet_request_payout(uuid, bigint, char, varchar, text) from public, anon, authenticated;
grant execute on function public.wallet_request_payout(uuid, bigint, char, varchar, text) to service_role;

-- 5. PAYOUT SETTLE: USER_PAYOUT_PENDING (-amount) -> EXTERNAL_PAYOUT (+amount)
create or replace function public.wallet_settle_payout(
  p_owner_id        uuid,
  p_amount          bigint,
  p_currency        char(3),
  p_idempotency_key varchar(128),
  p_description     text default 'Payout settled to bank'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pending_id    uuid;
  v_ext_id        uuid;
  v_pending_bal   bigint;
  v_pending_after bigint;
  v_ext_after     bigint;
  v_journal_id    uuid := gen_random_uuid();
  v_cur           char(3) := upper(coalesce(p_currency, 'IDR'));
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_PAYOUT_AMOUNT';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  if exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  v_pending_id := public.ensure_user_wallet(p_owner_id, 'USER_PAYOUT_PENDING', v_cur);

  select id into v_ext_id
  from public.wallets
  where owner_id is null and wallet_type = 'EXTERNAL_PAYOUT' and currency = v_cur;

  if v_ext_id is null then
    raise exception 'SYSTEM_WALLETS_NOT_INITIALIZED';
  end if;

  perform 1
  from public.wallets
  where id in (v_pending_id, v_ext_id)
  order by id
  for update;

  select balance into v_pending_bal from public.wallets where id = v_pending_id;
  if v_pending_bal < p_amount then
    raise exception 'INSUFFICIENT_PENDING_BALANCE';
  end if;

  update public.wallets
  set balance = balance - p_amount,
      version = version + 1
  where id = v_pending_id
  returning balance into v_pending_after;

  update public.wallets
  set balance = balance + p_amount,
      version = version + 1
  where id = v_ext_id
  returning balance into v_ext_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values
    (v_journal_id, v_pending_id, null, -p_amount, v_pending_after,
     'PAYOUT_SETTLE', p_idempotency_key, 0, p_description),
    (v_journal_id, v_ext_id,     null,  p_amount, v_ext_after,
     'PAYOUT_SETTLE', p_idempotency_key, 1, p_description);

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'amount', p_amount,
    'payout_pending_after', v_pending_after
  );
end;
$$;

revoke all on function public.wallet_settle_payout(uuid, bigint, char, varchar, text) from public, anon, authenticated;
grant execute on function public.wallet_settle_payout(uuid, bigint, char, varchar, text) to service_role;

-- 6. PAYOUT REVERSAL: USER_PAYOUT_PENDING (-amount) -> USER_AVAILABLE (+amount)
create or replace function public.wallet_reverse_payout(
  p_owner_id        uuid,
  p_amount          bigint,
  p_currency        char(3),
  p_idempotency_key varchar(128),
  p_description     text default 'Payout reversed to available balance'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pending_id    uuid;
  v_avail_id      uuid;
  v_pending_bal   bigint;
  v_pending_after bigint;
  v_avail_after   bigint;
  v_journal_id    uuid := gen_random_uuid();
  v_cur           char(3) := upper(coalesce(p_currency, 'IDR'));
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_PAYOUT_AMOUNT';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  if exists (select 1 from public.ledger_entries where idempotency_key = p_idempotency_key) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  v_pending_id := public.ensure_user_wallet(p_owner_id, 'USER_PAYOUT_PENDING', v_cur);
  v_avail_id := public.ensure_user_wallet(p_owner_id, 'USER_AVAILABLE', v_cur);

  perform 1
  from public.wallets
  where id in (v_pending_id, v_avail_id)
  order by id
  for update;

  select balance into v_pending_bal from public.wallets where id = v_pending_id;
  if v_pending_bal < p_amount then
    raise exception 'INSUFFICIENT_PENDING_BALANCE';
  end if;

  update public.wallets
  set balance = balance - p_amount,
      version = version + 1
  where id = v_pending_id
  returning balance into v_pending_after;

  update public.wallets
  set balance = balance + p_amount,
      version = version + 1
  where id = v_avail_id
  returning balance into v_avail_after;

  insert into public.ledger_entries (
    journal_id, wallet_id, escrow_order_id, amount, balance_after,
    entry_category, idempotency_key, leg_index, description
  ) values
    (v_journal_id, v_pending_id, null, -p_amount, v_pending_after,
     'PAYOUT_REVERSAL', p_idempotency_key, 0, p_description),
    (v_journal_id, v_avail_id,   null,  p_amount, v_avail_after,
     'PAYOUT_REVERSAL', p_idempotency_key, 1, p_description);

  return jsonb_build_object(
    'outcome', 'processed',
    'journal_id', v_journal_id,
    'amount', p_amount,
    'available_after', v_avail_after,
    'payout_pending_after', v_pending_after
  );
end;
$$;

revoke all on function public.wallet_reverse_payout(uuid, bigint, char, varchar, text) from public, anon, authenticated;
grant execute on function public.wallet_reverse_payout(uuid, bigint, char, varchar, text) to service_role;
