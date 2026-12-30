import type {
  CreatePaymentTransactionInput,
  CreatePaymentTransactionResult,
  PaymentProviderAdapter,
  PaymentProviderName,
  VerifiedWebhookEvent,
} from '@/lib/payments/types';

/**
 * Factory stub untuk provider payment gateway asli (Midtrans / Xendit / Duitku / Tripay).
 *
 * Sengaja TIDAK menebak URL endpoint, nama header signature, maupun field JSON
 * sebelum dokumentasi resmi terbaru provider diperiksa bersama.
 */
export function createProviderStubAdapter(
  name: Exclude<PaymentProviderName, 'mock' | 'manual'>
): PaymentProviderAdapter {
  const todoNote = `Adapter "${name}" belum diimplementasikan — TODO: perlu disesuaikan dengan dokumentasi resmi provider (endpoint create transaction, format auth header, header signature webhook, dan mapping field JSON).`;

  return {
    name,
    isConfigured: () => false,

    async createTransaction(
      _input: CreatePaymentTransactionInput
    ): Promise<CreatePaymentTransactionResult> {
      // TODO: perlu disesuaikan dengan dokumentasi resmi provider:
      // 1. Endpoint resmi Sandbox vs Production (berdasarkan process.env.PAYMENT_ENV).
      // 2. Format otentikasi request (Basic / Bearer / Merchant HMAC / API Key header).
      // 3. Payload item, customer contact, orderCode, gross amount, callbackUrl, dan expiry.
      // 4. Parsing paymentUrl / QRIS string / provider transaction ref dari response JSON.
      throw new Error(todoNote);
    },

    async verifyAndParseWebhook(
      _rawBody: string,
      _headers: Headers
    ): Promise<VerifiedWebhookEvent> {
      // TODO: perlu disesuaikan dengan dokumentasi resmi provider:
      // 1. Baca nama header signature / callback token resmi dari provider.
      // 2. Hitung verifikasi signature sesuai algoritma resmi (SHA512 / HMAC-SHA256 / MD5 / token)
      //    dan bandingkan menggunakan crypto.timingSafeEqual.
      // 3. Parse field event_key (idempotency), order_code, provider_ref, amount_idr, dan status resmi.
      return {
        validSignature: false,
        provider: name,
        eventKey: '',
        orderCode: '',
        providerRef: null,
        amountIdr: 0,
        status: 'failed',
        payloadSummary: {},
        reason: todoNote,
      };
    },
  };
}
