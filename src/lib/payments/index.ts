import { midtransPaymentAdapter } from '@/lib/payments/midtrans-adapter';
import { mockPaymentAdapter } from '@/lib/payments/mock-adapter';
import { createProviderStubAdapter } from '@/lib/payments/provider-stub';
import type { PaymentProviderAdapter, PaymentProviderName } from '@/lib/payments/types';

const adapters: Record<Exclude<PaymentProviderName, 'manual'>, PaymentProviderAdapter> = {
  mock: mockPaymentAdapter,
  midtrans: midtransPaymentAdapter,
  xendit: createProviderStubAdapter('xendit'),
  duitku: createProviderStubAdapter('duitku'),
  tripay: createProviderStubAdapter('tripay'),
};

export function getActivePaymentMode(): 'auto_gateway' | 'manual_qris' {
  const raw = (process.env.PAYMENT_MODE || 'auto_gateway').trim().toLowerCase();
  if (raw === 'manual_qris' || raw === 'manual') return 'manual_qris';
  if ((process.env.PAYMENT_PROVIDER || '').trim().toLowerCase() === 'manual') {
    return 'manual_qris';
  }
  return 'auto_gateway';
}

export function getConfiguredProviderName(): PaymentProviderName {
  if (getActivePaymentMode() === 'manual_qris') return 'manual';
  const raw = (process.env.PAYMENT_PROVIDER || 'mock').trim().toLowerCase();
  if (raw === 'midtrans' || raw === 'xendit' || raw === 'duitku' || raw === 'tripay' || raw === 'mock') {
    return raw;
  }
  return 'mock';
}

export function getPaymentAdapter(name: string): PaymentProviderAdapter | null {
  const key = name.trim().toLowerCase();
  if (key === 'mock' || key === 'midtrans' || key === 'xendit' || key === 'duitku' || key === 'tripay') {
    return adapters[key];
  }
  return null;
}

export function isMockPaySimulatorEnabled(): boolean {
  return (
    process.env.PAYMENT_ENV !== 'production' &&
    process.env.ENABLE_MOCK_PAY_SIMULATOR === 'true'
  );
}

export function isPaymentSandboxMode(): boolean {
  if (getActivePaymentMode() === 'manual_qris') return false;
  const provider = getConfiguredProviderName();
  if (provider === 'mock') return true;
  if (provider === 'midtrans') {
    return (process.env.MIDTRANS_IS_PRODUCTION || '').trim().toLowerCase() !== 'true';
  }
  return process.env.PAYMENT_ENV !== 'production';
}
