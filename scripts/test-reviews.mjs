import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Contract tests for delivery confirmation & product reviews (src/lib/reviews.ts):
 * 1. State transition guards: seller marks manual paid -> delivered; buyer confirms delivered -> completed;
 *    buyer can only review completed or paid_fulfilled orders.
 * 2. Reviewer display name masking (emails & names never leaked raw).
 * 3. Review validation bounds (integer 1..5, comment <= 500 chars).
 * 4. Rating summary aggregation rounding.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(__dirname, '../src/lib/reviews.ts');
const sourceCode = fs.readFileSync(sourcePath, 'utf8');
const transpiled = ts.transpileModule(sourceCode, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`;
const {
  canSellerMarkDelivered,
  canBuyerConfirmOrder,
  canBuyerReviewOrder,
  maskReviewerName,
  validateReviewInput,
  computeRatingSummary,
  formatRatingScore,
} = await import(dataUrl);

// 1. State transition guards
assert.equal(canSellerMarkDelivered('paid_pending_admin', 'manual_queue'), true);
assert.equal(canSellerMarkDelivered('paid_needs_review', 'manual_queue'), true);
assert.equal(canSellerMarkDelivered('delivered', 'manual_queue'), false);
assert.equal(canSellerMarkDelivered('completed', 'manual_queue'), false);
assert.equal(canSellerMarkDelivered('pending_payment', 'manual_queue'), false);
assert.equal(canSellerMarkDelivered('paid_pending_admin', 'auto_stock'), false);

assert.equal(canBuyerConfirmOrder('delivered'), true);
assert.equal(canBuyerConfirmOrder('paid_pending_admin'), false);
assert.equal(canBuyerConfirmOrder('completed'), false);
assert.equal(canBuyerConfirmOrder('pending_payment'), false);

assert.equal(canBuyerReviewOrder('completed'), true);
assert.equal(canBuyerReviewOrder('paid_fulfilled'), true);
assert.equal(canBuyerReviewOrder('delivered'), false);
assert.equal(canBuyerReviewOrder('paid_pending_admin'), false);
assert.equal(canBuyerReviewOrder('cancelled'), false);

// 2. Mask reviewer names
assert.equal(maskReviewerName(''), 'Pembeli');
assert.equal(maskReviewerName('danarasyah11@gmail.com'), 'da***1');
assert.equal(maskReviewerName('Raka'), 'Ra***');
assert.equal(maskReviewerName('Ab'), 'A***');
assert.equal(maskReviewerName('Budi Santoso'), 'Bu***o');

// 3. Review validation bounds
assert.deepEqual(validateReviewInput({ rating: 5, comment: '  Cepat banget!  ' }), {
  ok: true,
  rating: 5,
  comment: 'Cepat banget!',
});
assert.equal(validateReviewInput({ rating: 0 }).ok, false);
assert.equal(validateReviewInput({ rating: 6 }).ok, false);
assert.equal(validateReviewInput({ rating: 4.5 }).ok, false);
assert.equal(validateReviewInput({ rating: 'abc' }).ok, false);
assert.equal(validateReviewInput({ rating: 5, comment: 'a'.repeat(501) }).ok, false);
assert.equal(validateReviewInput({ rating: 1, comment: 'a'.repeat(500) }).ok, true);

// 4. Aggregation
assert.deepEqual(computeRatingSummary([]), { avg: 0, count: 0 });
assert.deepEqual(computeRatingSummary([5, 4, 5]), { avg: 4.7, count: 3 });
assert.equal(formatRatingScore(5), '5,0');
assert.equal(formatRatingScore(4.7), '4,7');

console.log('ALL_REVIEW_CONFIRMATION_TESTS_PASSED');
