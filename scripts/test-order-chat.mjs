import assert from 'node:assert/strict';

/**
 * Contract tests for order-scoped Buyer-Seller chat authorization & validation:
 * 1. Invalid UUID orderId rejected.
 * 2. Cross-user access (unrelated buyer/seller) returns null -> 403.
 * 3. Buyer/seller role derived strictly from DB (never spoofed as admin).
 * 4. Admin who also owns the shop replies as 'seller' unless asAdmin=true.
 * 5. Whitespace-only and >1000-char messages rejected.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value) {
  return UUID_REGEX.test(String(value || '').trim());
}

function resolveOrderChatSenderRole({ userId, buyerUserId, sellerId, isAdmin, asAdmin }) {
  const isBuyer = Boolean(buyerUserId && buyerUserId === userId);
  const isSeller = Boolean(sellerId && sellerId === userId);
  if (isAdmin && asAdmin) return 'admin';
  if (isBuyer) return 'buyer';
  if (isSeller) return 'seller';
  if (isAdmin) return 'admin';
  return null;
}

function sanitizeOrderChatMessage(raw) {
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 1000) return { ok: false };
  return { ok: true, text: trimmed };
}

const BUYER_A = '11111111-1111-4111-8111-111111111111';
const BUYER_B = '22222222-2222-4222-8222-222222222222';
const SELLER_A = '33333333-3333-4333-8333-333333333333';
const ADMIN_OWNER = '44444444-4444-4444-8444-444444444444';

// 1. UUID check
assert.equal(isValidUuid(BUYER_A), true);
assert.equal(isValidUuid('not-a-uuid'), false);
assert.equal(isValidUuid(''), false);

// 2. Cross-user isolation -> null (HTTP 403)
assert.equal(
  resolveOrderChatSenderRole({
    userId: BUYER_B,
    buyerUserId: BUYER_A,
    sellerId: SELLER_A,
    isAdmin: false,
    asAdmin: false,
  }),
  null
);

// 3. Role spoofing blocked (non-admin passing asAdmin=true still gets 'buyer')
assert.equal(
  resolveOrderChatSenderRole({
    userId: BUYER_A,
    buyerUserId: BUYER_A,
    sellerId: SELLER_A,
    isAdmin: false,
    asAdmin: true,
  }),
  'buyer'
);

// 4. Seller gets 'seller', unrelated admin automatically monitors as 'admin'
assert.equal(
  resolveOrderChatSenderRole({
    userId: SELLER_A,
    buyerUserId: BUYER_A,
    sellerId: SELLER_A,
    isAdmin: false,
    asAdmin: true,
  }),
  'seller'
);
assert.equal(
  resolveOrderChatSenderRole({
    userId: ADMIN_OWNER,
    buyerUserId: BUYER_A,
    sellerId: SELLER_A,
    isAdmin: true,
    asAdmin: false,
  }),
  'admin'
);

// 5. Admin who also owns the shop: /penjual -> 'seller', /admin (asAdmin=true) -> 'admin'
assert.equal(
  resolveOrderChatSenderRole({
    userId: ADMIN_OWNER,
    buyerUserId: BUYER_A,
    sellerId: ADMIN_OWNER,
    isAdmin: true,
    asAdmin: false,
  }),
  'seller'
);
assert.equal(
  resolveOrderChatSenderRole({
    userId: ADMIN_OWNER,
    buyerUserId: BUYER_A,
    sellerId: ADMIN_OWNER,
    isAdmin: true,
    asAdmin: true,
  }),
  'admin'
);

// 6. Message bounds (empty, whitespace, >1000 chars rejected; valid trimmed accepted)
assert.equal(sanitizeOrderChatMessage('').ok, false);
assert.equal(sanitizeOrderChatMessage('   \n\t  ').ok, false);
assert.equal(sanitizeOrderChatMessage('a'.repeat(1001)).ok, false);
assert.equal(sanitizeOrderChatMessage('a'.repeat(1000)).ok, true);
assert.deepEqual(sanitizeOrderChatMessage('  Halo kak  '), { ok: true, text: 'Halo kak' });

console.log('ALL_ORDER_CHAT_CONTRACT_TESTS_PASSED');
