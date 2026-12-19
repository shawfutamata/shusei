import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestQuotaReached } from '../mobile/src/lib/request-quota.ts';

test('投稿枠は、上限がある場合にのみフォームを閉じる', () => {
  assert.equal(requestQuotaReached(undefined), false);
  assert.equal(requestQuotaReached({ requestLimit: -1, requestsThisMonth: 100 }), false);
  assert.equal(requestQuotaReached({ requestLimit: 3, requestsThisMonth: 2 }), false);
  assert.equal(requestQuotaReached({ requestLimit: 3, requestsThisMonth: 3 }), true);
  assert.equal(requestQuotaReached({ requestLimit: 3, requestsThisMonth: 4 }), true);
  assert.equal(requestQuotaReached({ requestLimit: 0, requestsThisMonth: 0 }), true);
});
