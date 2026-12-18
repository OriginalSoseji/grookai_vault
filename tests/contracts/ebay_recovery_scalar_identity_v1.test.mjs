import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSellerRecovery } from '../../apps/web/src/lib/ebay/sellerRecovery.ts';

const original = {"dirty":true,"draftId":"00000000-0000-4000-8000-000000000005","input":{"aspects":{"Language":["English","Japanese"]},"categoryId":"test","condition":{"conditionId":"manual","description":"Reviewed","descriptors":[{"id":"grade","values":["raw"]}]},"description":"Physical copy","locationKey":"fixture","policies":{"fulfillment":"pickup","payment":"p","return":"r"},"priceCents":1499,"title":"Sample 15 TEST"},"pending":{"action":"prepare","requestId":"00000000-0000-4000-8000-000000000006","revision":17},"pendingPhoto":{"filename":"copy.png","id":"00000000-0000-4000-8000-000000000007","sha256":"abababababababababababababababababababababababababababababababab"},"revision":17,"version":1};
test('retains a scalar draft ID and photo digest', () => {
  assert.deepEqual(readSellerRecovery(JSON.stringify(original)), original);
});
for (const [field, shape] of [["draftId", "singleton"], ["draftId", "nested"], ["pendingPhoto.sha256", "singleton"], ["pendingPhoto.sha256", "nested"]]) {
  test('rejects coerced ' + field + ' ' + shape, () => {
    const saved = structuredClone(original);
    const obj = field === 'draftId' ? saved : saved.pendingPhoto;
    const key = field.split('.').at(-1);
    obj[key] = shape === 'singleton' ? [obj[key]] : [[obj[key]]];
    assert.equal(readSellerRecovery(JSON.stringify(saved)), null);
  });
}
