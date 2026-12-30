import 'server-only';
import { randomBytes } from 'node:crypto';

export function generateOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += chars[buf[i] % chars.length];
  }
  return `RPN-${suffix}`;
}

export function generateUniqueCode(enabled: boolean): number {
  if (!enabled) return 0;
  const buf = randomBytes(2);
  const val = ((buf[0] << 8) | buf[1]) % 999;
  return val + 1; // 1..999
}
