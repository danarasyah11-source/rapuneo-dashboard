import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient, isSupabaseServerConfigured } from '@/lib/supabase/server';
import {
  MOCK_SIGNATURE_HEADER,
  mockPaymentAdapter,
  signMockWebhookPayload,
} from '@/lib/payments/mock-adapter';
import { isMockPaySimulatorEnabled as checkSimulatorFlag } from '@/lib/payments';

export const dynamic = 'force-dynamic';

const mockPaySchema = z.object({
  orderCode: z.string().trim().min(5).max(20),
  eventId: z.string().trim().min(3).max(80).optional(),
  amountOverrideIdr: z.number().int().min(0).optional(),
});

/**
 * Simulator pembayaran SANDBOX khusus Local & Vercel Preview.
 *
 * Nonaktif otomatis (403) jika PAYMENT_ENV === 'production' atau
 * ENABLE_MOCK_PAY_SIMULATOR !== 'true'.
 *
 * Menandatangani payload webhook dengan HMAC resmi mock adapter lalu
 * memprosesnya melalui `confirm_order_payment_atomic` yang sama persis
 * dengan endpoint webhook produksi.
 */
export async function POST(request: Request) {
  if (!checkSimulatorFlag()) {
    return NextResponse.json(
      { error: 'Simulator mock payment nonaktif di environment ini.' },
      { status: 403 }
    );
  }

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ error: 'Supabase belum dikonfigurasi.' }, { status: 503 });
  }

  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';
  if (!secret) {
    return NextResponse.json(
      { error: 'PAYMENT_WEBHOOK_SECRET belum diset di environment Preview/Lokal.' },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON tidak valid.' }, { status: 400 });
  }

  const parsed = mockPaySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Input simulasi tidak valid.' }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  const orderCode = parsed.data.orderCode.toUpperCase();
  const { data: order } = await supabase
    .from('orders')
    .select('order_code, total_idr, status')
    .eq('order_code', orderCode)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 });
  }

  const payload = {
    event_id: parsed.data.eventId || `SIM-${orderCode}-${Date.now()}`,
    order_code: order.order_code,
    provider_ref: `MOCK-SIM-${orderCode}`,
    amount_idr: parsed.data.amountOverrideIdr ?? order.total_idr,
    status: 'paid',
  };

  const rawBody = JSON.stringify(payload);
  const sig = signMockWebhookPayload(rawBody, secret);
  const headers = new Headers({
    'content-type': 'application/json',
    [MOCK_SIGNATURE_HEADER]: sig,
  });

  const event = await mockPaymentAdapter.verifyAndParseWebhook(rawBody, headers);
  if (!event.validSignature) {
    return NextResponse.json({ error: 'Verifikasi signature mock gagal.' }, { status: 401 });
  }

  const { data: rpcResult, error: rpcErr } = await supabase.rpc('confirm_order_payment_atomic', {
    p_order_code: event.orderCode,
    p_provider: event.provider,
    p_event_key: event.eventKey,
    p_amount_idr: event.amountIdr,
    p_provider_ref: event.providerRef,
    p_payload_summary: event.payloadSummary,
  });

  if (rpcErr) {
    return NextResponse.json({ error: 'Gagal memproses simulasi pembayaran.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, sandbox: true, result: rpcResult });
}
