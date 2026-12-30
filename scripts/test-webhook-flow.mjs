import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Automated smoke test for RAPUNEO payment webhook contract:
 * 1. Valid HMAC-SHA256 signature verification (timing-safe).
 * 2. Invalid signature rejection.
 * 3. Idempotency (duplicate webhook does not double-deliver stock).
 * 4. Amount mismatch rejection.
 * 5. auto_stock fulfillment & out-of-stock-after-payment incident logging.
 * 6. manual_queue fulfillment transitioning to paid_pending_admin.
 */

const SECRET = 'sandbox-test-secret-key-0123456789';

function sign(rawBody, secret = SECRET) {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

function verifyHex(a, b) {
  const ca = String(a || '').trim().toLowerCase();
  const cb = String(b || '').trim().toLowerCase();
  if (!ca || !cb || ca.length !== cb.length) return false;
  if (!/^[0-9a-f]+$/.test(ca) || !/^[0-9a-f]+$/.test(cb)) return false;
  return timingSafeEqual(Buffer.from(ca, 'hex'), Buffer.from(cb, 'hex'));
}

// In-memory mirror of Supabase RPC semantics to validate contract without external network
function createMockStore() {
  return {
    processedEvents: new Set(),
    orders: new Map([
      [
        'RPN-AUTO0001',
        { code: 'RPN-AUTO0001', type: 'auto_stock', total: 15000, qty: 1, status: 'pending_payment', reserved: ['SANDBOX-RBX-0001'] },
      ],
      [
        'RPN-AUTO0002',
        { code: 'RPN-AUTO0002', type: 'auto_stock', total: 15000, qty: 1, status: 'expired', reserved: [] },
      ],
      [
        'RPN-MAN0001',
        { code: 'RPN-MAN0001', type: 'manual_queue', total: 14000, qty: 1, status: 'pending_payment', robloxUsername: 'TestPlayer' },
      ],
    ]),
    availableCodes: [],
    soldCodes: [],
    logs: [],
  };
}

function handleWebhook(store, rawBody, signatureHeader) {
  const expected = sign(rawBody);
  if (!verifyHex(signatureHeader, expected)) {
    return { httpStatus: 401, outcome: 'invalid_signature' };
  }
  const ev = JSON.parse(rawBody);
  const key = `mock:${ev.event_id}`;
  if (store.processedEvents.has(key)) {
    return { httpStatus: 200, outcome: 'duplicate' };
  }
  store.processedEvents.add(key);

  const ord = store.orders.get(ev.order_code);
  if (!ord) return { httpStatus: 200, outcome: 'order_not_found' };
  if (['paid_fulfilled', 'paid_pending_admin', 'completed', 'paid_needs_review'].includes(ord.status)) {
    return { httpStatus: 200, outcome: 'already_paid' };
  }
  if (ev.amount_idr !== ord.total) {
    store.logs.push({ type: 'AMOUNT_MISMATCH', orderCode: ord.code });
    return { httpStatus: 200, outcome: 'amount_mismatch' };
  }

  if (ord.type === 'auto_stock') {
    if (ord.reserved.length >= ord.qty) {
      store.soldCodes.push(...ord.reserved);
      ord.status = 'paid_fulfilled';
    } else if (store.availableCodes.length >= ord.qty) {
      const taken = store.availableCodes.splice(0, ord.qty);
      store.soldCodes.push(...taken);
      ord.status = 'paid_fulfilled';
    } else {
      ord.status = 'paid_needs_review';
      store.logs.push({ type: 'LATE_PAYMENT_OUT_OF_STOCK', orderCode: ord.code });
    }
  } else {
    ord.status = 'paid_pending_admin';
  }
  return { httpStatus: 200, outcome: 'processed', status: ord.status };
}

const store = createMockStore();

// 1. Invalid signature -> 401
const badBody = JSON.stringify({ event_id: 'EV-BAD', order_code: 'RPN-AUTO0001', amount_idr: 15000, status: 'paid' });
assert.equal(handleWebhook(store, badBody, 'deadbeef').httpStatus, 401);
assert.equal(store.orders.get('RPN-AUTO0001').status, 'pending_payment');

// 2. Amount mismatch -> no unlock + logged
const mismatchBody = JSON.stringify({ event_id: 'EV-MIS', order_code: 'RPN-AUTO0001', amount_idr: 1000, status: 'paid' });
assert.equal(handleWebhook(store, mismatchBody, sign(mismatchBody)).outcome, 'amount_mismatch');
assert.equal(store.orders.get('RPN-AUTO0001').status, 'pending_payment');
assert.equal(store.logs.some((l) => l.type === 'AMOUNT_MISMATCH'), true);

// 3. Valid auto_stock paid webhook -> paid_fulfilled
const okBody = JSON.stringify({ event_id: 'EV-OK-1', order_code: 'RPN-AUTO0001', amount_idr: 15000, status: 'paid' });
assert.equal(handleWebhook(store, okBody, sign(okBody)).status, 'paid_fulfilled');
assert.equal(store.soldCodes.length, 1);

// 4. Duplicate webhook (idempotency) -> duplicate, still only 1 sold code
assert.equal(handleWebhook(store, okBody, sign(okBody)).outcome, 'duplicate');
assert.equal(store.soldCodes.length, 1);

// 5. Late payment with empty stock -> paid_needs_review + incident log
const lateBody = JSON.stringify({ event_id: 'EV-LATE', order_code: 'RPN-AUTO0002', amount_idr: 15000, status: 'paid' });
assert.equal(handleWebhook(store, lateBody, sign(lateBody)).status, 'paid_needs_review');
assert.equal(store.logs.some((l) => l.type === 'LATE_PAYMENT_OUT_OF_STOCK'), true);

// 6. Valid manual_queue paid webhook -> paid_pending_admin
const manBody = JSON.stringify({ event_id: 'EV-MAN-1', order_code: 'RPN-MAN0001', amount_idr: 14000, status: 'paid' });
assert.equal(handleWebhook(store, manBody, sign(manBody)).status, 'paid_pending_admin');

console.log('ALL_PAYMENT_WEBHOOK_CONTRACT_TESTS_PASSED');
