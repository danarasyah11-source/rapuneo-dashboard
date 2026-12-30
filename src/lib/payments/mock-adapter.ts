import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  CreatePaymentTransactionInput,
  CreatePaymentTransactionResult,
  NormalizedWebhookStatus,
  PaymentProviderAdapter,
  VerifiedWebhookEvent,
} from '@/lib/payments/types';

export const MOCK_SIGNATURE_HEADER = 'x-rapuneo-mock-signature';

export function signMockWebhookPayload(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

function safeHexEqual(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;
  return timingSafeEqual(Buffer.from(cleanA, 'hex'), Buffer.from(cleanB, 'hex'));
}

function getMockWebhookSecret(): string {
  return process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';
}

/**
 * Mock/Stub Sandbox Adapter untuk pengujian alur Checkout + Webhook + Idempotency
 * sebelum provider payment gateway asli dipilih & diverifikasi dokumentasinya.
 */
export const mockPaymentAdapter: PaymentProviderAdapter = {
  name: 'mock',
  isConfigured: () => Boolean(getMockWebhookSecret()),

  async createTransaction(
    input: CreatePaymentTransactionInput
  ): Promise<CreatePaymentTransactionResult> {
    const providerRef = `MOCK-${input.orderCode}-${Date.now().toString(36).toUpperCase()}`;
    const simulatorAllowed =
      process.env.PAYMENT_ENV !== 'production' &&
      process.env.ENABLE_MOCK_PAY_SIMULATOR === 'true';

    return {
      provider: 'mock',
      providerRef,
      paymentUrl: simulatorAllowed
        ? `/cek-pesanan?order=${encodeURIComponent(input.orderCode)}&mock_ref=${encodeURIComponent(providerRef)}`
        : null,
      qrString: null,
      instructions:
        'Mode SANDBOX (Mock Adapter): tidak ada uang sungguhan yang ditarik. Gunakan tombol simulasi bayar di halaman Cek Pesanan atau kirim webhook bertanda tangan HMAC ke /api/webhooks/mock.',
      rawResponseSanitized: {
        sandbox: true,
        mockRef: providerRef,
        expectedAmountIdr: input.amountIdr,
        expiresAtIso: input.expiresAtIso,
      },
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    headers: Headers
  ): Promise<VerifiedWebhookEvent> {
    const secret = getMockWebhookSecret();
    if (!secret) {
      return {
        validSignature: false,
        provider: 'mock',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'PAYMENT_WEBHOOK_SECRET belum diset di environment server.',
      };
    }

    const receivedSig = headers.get(MOCK_SIGNATURE_HEADER) || '';
    const expectedSig = signMockWebhookPayload(rawBody, secret);
    if (!safeHexEqual(receivedSig, expectedSig)) {
      return {
        validSignature: false,
        provider: 'mock',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'Signature HMAC mock webhook tidak valid.',
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return {
        validSignature: true,
        provider: 'mock',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'Body JSON webhook tidak valid.',
      };
    }

    const eventKey = String(parsed.event_id || '').trim();
    const orderCode = String(parsed.order_code || '').trim().toUpperCase();
    const providerRef = parsed.provider_ref ? String(parsed.provider_ref).trim() : null;
    const amountIdr = Number(parsed.amount_idr);
    const rawStatus = String(parsed.status || '').toLowerCase();

    const status: NormalizedWebhookStatus =
      rawStatus === 'paid' || rawStatus === 'settlement'
        ? 'paid'
        : rawStatus === 'expired'
          ? 'expired'
          : rawStatus === 'failed'
            ? 'failed'
            : 'pending';

    return {
      validSignature: true,
      provider: 'mock',
      eventKey,
      orderCode,
      providerRef,
      amountIdr: Number.isFinite(amountIdr) ? Math.round(amountIdr) : -1,
      status,
      payloadSummary: {
        eventId: eventKey,
        status,
        amountIdr: Number.isFinite(amountIdr) ? Math.round(amountIdr) : null,
        sandbox: true,
      },
    };
  },
};
