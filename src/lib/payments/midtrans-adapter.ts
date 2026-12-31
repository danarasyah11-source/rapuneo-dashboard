import { createHash, timingSafeEqual } from 'node:crypto';
import type {
  CreatePaymentTransactionInput,
  CreatePaymentTransactionResult,
  NormalizedWebhookStatus,
  PaymentProviderAdapter,
  VerifiedWebhookEvent,
} from '@/lib/payments/types';

const MIDTRANS_SANDBOX_BASE_URL = 'https://api.sandbox.midtrans.com';
const MIDTRANS_PRODUCTION_BASE_URL = 'https://api.midtrans.com';

interface MidtransChargeAction {
  name?: string;
  method?: string;
  url?: string;
}

interface MidtransChargeResponse {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  gross_amount?: string;
  payment_type?: string;
  transaction_status?: string;
  expiry_time?: string;
  qr_string?: string;
  actions?: MidtransChargeAction[];
}

export function getMidtransServerKey(): string {
  return process.env.MIDTRANS_SERVER_KEY?.trim() || '';
}

/**
 * Sejak 28 Oktober 2026, Midtrans memisahkan Server Key (Basic Auth API)
 * dan Signature Secret Key (verifikasi webhook signature_key).
 * Fallback ke MIDTRANS_SERVER_KEY hanya jika MIDTRANS_SIGNATURE_SECRET_KEY belum diset.
 */
export function getMidtransSignatureSecretKey(): string {
  return process.env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() || getMidtransServerKey();
}

export function isMidtransProduction(): boolean {
  const flag = (process.env.MIDTRANS_IS_PRODUCTION || '').trim().toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  const serverKey = getMidtransServerKey();
  return Boolean(serverKey) && !serverKey.startsWith('SB-');
}

export function getMidtransBaseUrl(): string {
  return isMidtransProduction() ? MIDTRANS_PRODUCTION_BASE_URL : MIDTRANS_SANDBOX_BASE_URL;
}

export function getMidtransQrisAcquirer(): string {
  const raw = (process.env.MIDTRANS_QRIS_ACQUIRER || 'gopay').trim().toLowerCase();
  return raw || 'gopay';
}

export function computeMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  secretKey: string
): string {
  return createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${secretKey}`, 'utf8')
    .digest('hex');
}

export function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string,
  statusCode?: string
): NormalizedWebhookStatus {
  const tx = transactionStatus.trim().toLowerCase();
  const fraud = (fraudStatus || '').trim().toLowerCase();
  const code = (statusCode || '').trim();

  if (tx === 'settlement') {
    return code && code !== '200' ? 'pending' : 'paid';
  }
  if (tx === 'capture') {
    if (!fraud || fraud === 'accept') {
      return code && code !== '200' ? 'pending' : 'paid';
    }
    return 'pending';
  }
  if (tx === 'expire') return 'expired';
  if (tx === 'deny' || tx === 'cancel' || tx === 'failure') return 'failed';
  return 'pending';
}

function safeHexEqual(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;
  return timingSafeEqual(Buffer.from(cleanA, 'hex'), Buffer.from(cleanB, 'hex'));
}

function isSafeHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.startsWith('https://');
}

function extractQrImageUrl(actions: MidtransChargeAction[] | undefined): string | null {
  if (!Array.isArray(actions)) return null;
  const preferred = actions.find(
    (a) => a.name === 'generate-qr-code-v2' && isSafeHttpsUrl(a.url)
  );
  if (preferred?.url) return preferred.url.trim();
  const fallback = actions.find(
    (a) => a.name === 'generate-qr-code' && isSafeHttpsUrl(a.url)
  );
  return fallback?.url ? fallback.url.trim() : null;
}

function formatItemName(productName: string, qty: number): string {
  const clean = productName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Produk RAPUNEO';
  if (qty <= 1) return clean.slice(0, 50);
  const suffix = ` (${qty}x)`;
  return `${clean.slice(0, Math.max(1, 50 - suffix.length))}${suffix}`;
}

function buildCustomerDetails(buyerContact: string): Record<string, string> {
  const contact = buyerContact.trim();
  const details: Record<string, string> = {
    first_name: 'Pembeli RAPUNEO',
  };
  if (contact.includes('@')) {
    details.email = contact.slice(0, 100);
  } else {
    const digits = contact.replace(/\D/g, '');
    if (digits.length >= 6) {
      details.phone = digits.slice(0, 19);
    }
  }
  return details;
}

function resolveExpiryMinutes(expiresAtIso: string): number {
  const targetMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(targetMs)) return 30;
  const diffMinutes = Math.round((targetMs - Date.now()) / 60000);
  return Math.max(5, Math.min(1440, diffMinutes));
}

export const midtransPaymentAdapter: PaymentProviderAdapter = {
  name: 'midtrans',
  isConfigured: () => Boolean(getMidtransServerKey() && getMidtransSignatureSecretKey()),

  async createTransaction(
    input: CreatePaymentTransactionInput
  ): Promise<CreatePaymentTransactionResult> {
    const serverKey = getMidtransServerKey();
    if (!serverKey) {
      throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi di server.');
    }

    const grossAmount = Math.round(input.amountIdr);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      throw new Error('Nominal transaksi Midtrans tidak valid.');
    }

    const isProd = isMidtransProduction();
    const baseUrl = isProd ? MIDTRANS_PRODUCTION_BASE_URL : MIDTRANS_SANDBOX_BASE_URL;
    const acquirer = getMidtransQrisAcquirer();
    const expiryDuration = resolveExpiryMinutes(input.expiresAtIso);
    const authHeader = `Basic ${Buffer.from(`${serverKey}:`, 'utf8').toString('base64')}`;

    const payload = {
      payment_type: 'qris',
      transaction_details: {
        order_id: input.orderCode,
        gross_amount: grossAmount,
      },
      item_details: [
        {
          id: input.orderCode,
          price: grossAmount,
          quantity: 1,
          name: formatItemName(input.productName, input.qty),
        },
      ],
      customer_details: buildCustomerDetails(input.buyerContact),
      qris: {
        acquirer,
      },
      custom_expiry: {
        expiry_duration: expiryDuration,
        unit: 'minute',
      },
    };

    const requestHeaders: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: authHeader,
    };
    if (input.webhookUrl.startsWith('https://')) {
      requestHeaders['X-Override-Notification'] = input.webhookUrl;
    }

    const res = await fetch(`${baseUrl}/v2/charge`, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    let json: MidtransChargeResponse;
    try {
      json = (await res.json()) as MidtransChargeResponse;
    } catch {
      throw new Error(`Respon Midtrans tidak valid (HTTP ${res.status}).`);
    }

    const statusCode = String(json.status_code || '');
    const statusMessage = String(json.status_message || 'Tidak ada pesan status').slice(0, 140);

    if (!res.ok || (statusCode !== '200' && statusCode !== '201')) {
      throw new Error(
        `Midtrans QRIS charge gagal (HTTP ${res.status}, kode ${statusCode || '-'}): ${statusMessage}`
      );
    }

    const qrImageUrl = extractQrImageUrl(json.actions);
    const qrString = typeof json.qr_string === 'string' && json.qr_string.trim()
      ? json.qr_string.trim()
      : null;

    if (!qrImageUrl && !qrString) {
      throw new Error('Midtrans tidak mengembalikan gambar QRIS atau qr_string.');
    }

    const providerRef = String(json.transaction_id || input.orderCode).trim();

    return {
      provider: 'midtrans',
      providerRef,
      paymentUrl: qrImageUrl,
      qrString,
      instructions:
        'Scan QRIS dinamis di bawah menggunakan DANA, GoPay, OVO, ShopeePay, atau mobile banking. Status pesanan akan otomatis berubah menjadi LUNAS setelah pembayaran berhasil.',
      rawResponseSanitized: {
        sandbox: !isProd,
        statusCode,
        statusMessage,
        transactionStatus: json.transaction_status || 'pending',
        paymentType: json.payment_type || 'qris',
        acquirer,
        expiryTime: json.expiry_time || null,
        hasQrUrl: Boolean(qrImageUrl),
        hasQrString: Boolean(qrString),
      },
    };
  },

  async verifyAndParseWebhook(
    rawBody: string,
    _headers: Headers
  ): Promise<VerifiedWebhookEvent> {
    const secretKey = getMidtransSignatureSecretKey();
    if (!secretKey) {
      return {
        validSignature: false,
        provider: 'midtrans',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'MIDTRANS_SIGNATURE_SECRET_KEY / MIDTRANS_SERVER_KEY belum diset di server.',
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return {
        validSignature: false,
        provider: 'midtrans',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'Body JSON notifikasi Midtrans tidak valid.',
      };
    }

    // Pertahankan string mentah untuk signature SHA-512 (contoh gross_amount "15000.00")
    const rawOrderId = typeof parsed.order_id === 'string' ? parsed.order_id : String(parsed.order_id ?? '');
    const rawStatusCode = typeof parsed.status_code === 'string' ? parsed.status_code : String(parsed.status_code ?? '');
    const rawGrossAmount = typeof parsed.gross_amount === 'string' ? parsed.gross_amount : String(parsed.gross_amount ?? '');
    const receivedSig = typeof parsed.signature_key === 'string' ? parsed.signature_key : '';

    if (!rawOrderId || !rawStatusCode || !rawGrossAmount || !receivedSig) {
      return {
        validSignature: false,
        provider: 'midtrans',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'Field signature notifikasi Midtrans tidak lengkap.',
      };
    }

    const expectedSig = computeMidtransSignature(rawOrderId, rawStatusCode, rawGrossAmount, secretKey);
    if (!safeHexEqual(receivedSig, expectedSig)) {
      return {
        validSignature: false,
        provider: 'midtrans',
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: 'Signature SHA-512 Midtrans tidak valid.',
      };
    }

    const orderCode = rawOrderId.trim().toUpperCase();
    const transactionId = typeof parsed.transaction_id === 'string' ? parsed.transaction_id.trim() : '';
    const txStatus = typeof parsed.transaction_status === 'string' ? parsed.transaction_status.trim().toLowerCase() : '';
    const fraudStatus = typeof parsed.fraud_status === 'string' ? parsed.fraud_status.trim().toLowerCase() : '';
    const paymentType = typeof parsed.payment_type === 'string' ? parsed.payment_type.trim().toLowerCase() : 'qris';

    const status = mapMidtransStatus(txStatus, fraudStatus, rawStatusCode);
    const numericAmount = Number(rawGrossAmount);
    const amountIdr = Number.isFinite(numericAmount) && Number.isInteger(numericAmount)
      ? numericAmount
      : -1;

    const eventKeyBase = transactionId || orderCode;
    const eventKey = `${eventKeyBase}:${txStatus || 'unknown'}${fraudStatus ? `:${fraudStatus}` : ''}`;

    return {
      validSignature: true,
      provider: 'midtrans',
      eventKey,
      orderCode,
      providerRef: transactionId || null,
      amountIdr,
      status,
      payloadSummary: {
        transactionId: transactionId || null,
        transactionStatus: txStatus || null,
        fraudStatus: fraudStatus || null,
        statusCode: rawStatusCode,
        paymentType,
        grossAmount: rawGrossAmount,
      },
    };
  },
};
