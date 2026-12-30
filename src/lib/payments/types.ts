export type PaymentProviderName = 'mock' | 'manual' | 'midtrans' | 'xendit' | 'duitku' | 'tripay';

export interface CreatePaymentTransactionInput {
  orderCode: string;
  productName: string;
  qty: number;
  amountIdr: number;
  buyerContact: string;
  returnUrl: string;
  webhookUrl: string;
  expiresAtIso: string;
}

export interface CreatePaymentTransactionResult {
  provider: PaymentProviderName;
  providerRef: string;
  paymentUrl: string | null;
  qrString: string | null;
  instructions: string;
  rawResponseSanitized: Record<string, unknown>;
}

export type NormalizedWebhookStatus = 'paid' | 'pending' | 'expired' | 'failed';

export interface VerifiedWebhookEvent {
  validSignature: boolean;
  provider: PaymentProviderName;
  eventKey: string;
  orderCode: string;
  providerRef: string | null;
  amountIdr: number;
  status: NormalizedWebhookStatus;
  payloadSummary: Record<string, unknown>;
  reason?: string;
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  readonly isConfigured: () => boolean;
  createTransaction: (
    input: CreatePaymentTransactionInput
  ) => Promise<CreatePaymentTransactionResult>;
  verifyAndParseWebhook: (
    rawBody: string,
    headers: Headers
  ) => Promise<VerifiedWebhookEvent>;
}
