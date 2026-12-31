import 'server-only';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export interface EscrowRpcResult {
  outcome: 'processed' | 'duplicate' | 'invalid_state' | 'amount_mismatch';
  journal_id?: string;
  order_id?: string;
  status?: string;
  gross_amount?: number;
  seller_net_amount?: number;
  fee_amount?: number;
  refunded_amount?: number;
  expected?: number;
  received?: number;
  amount?: number;
  available_after?: number;
  payout_pending_after?: number;
}

export async function recordEscrowPayin(params: {
  orderId: string;
  idempotencyKey: string;
  amount: number;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('escrow_record_payin', {
    p_order_id: params.orderId,
    p_idempotency_key: params.idempotencyKey,
    p_amount: Math.round(params.amount),
    p_description: params.description || 'Escrow pay-in confirmed',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}

export async function releaseEscrowFunds(params: {
  orderId: string;
  idempotencyKey: string;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('escrow_release_funds', {
    p_order_id: params.orderId,
    p_idempotency_key: params.idempotencyKey,
    p_description: params.description || 'Escrow released to seller',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}

export async function refundEscrowOrder(params: {
  orderId: string;
  idempotencyKey: string;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('escrow_refund_order', {
    p_order_id: params.orderId,
    p_idempotency_key: params.idempotencyKey,
    p_description: params.description || 'Escrow refunded to buyer',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}

export async function requestWalletPayout(params: {
  ownerId: string;
  amount: number;
  currency?: string;
  idempotencyKey: string;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('wallet_request_payout', {
    p_owner_id: params.ownerId,
    p_amount: Math.round(params.amount),
    p_currency: (params.currency || 'IDR').toUpperCase(),
    p_idempotency_key: params.idempotencyKey,
    p_description: params.description || 'Payout requested',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}

export async function settleWalletPayout(params: {
  ownerId: string;
  amount: number;
  currency?: string;
  idempotencyKey: string;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('wallet_settle_payout', {
    p_owner_id: params.ownerId,
    p_amount: Math.round(params.amount),
    p_currency: (params.currency || 'IDR').toUpperCase(),
    p_idempotency_key: params.idempotencyKey,
    p_description: params.description || 'Payout settled to bank',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}

export async function reverseWalletPayout(params: {
  ownerId: string;
  amount: number;
  currency?: string;
  idempotencyKey: string;
  description?: string;
}): Promise<EscrowRpcResult> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('wallet_reverse_payout', {
    p_owner_id: params.ownerId,
    p_amount: Math.round(params.amount),
    p_currency: (params.currency || 'IDR').toUpperCase(),
    p_idempotency_key: params.idempotencyKey,
    p_description: params.description || 'Payout reversed to available balance',
  });
  if (error) throw new Error(error.message);
  return data as EscrowRpcResult;
}
