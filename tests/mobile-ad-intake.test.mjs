import assert from 'node:assert/strict';
import test from 'node:test';
import { mobileAdIntakeAllowed } from '../mobile/src/lib/mobile-ad-intake.ts';

const date = (value) => new Date(value);
const active = { campaignPlan: true, campaignUntil: '2027-02-28' };

test('広告の受付期限は端末のタイムゾーンによらず日本時間', () => {
  assert.equal(mobileAdIntakeAllowed(active, date('2027-02-28T14:59:59.999Z')), true);
  assert.equal(mobileAdIntakeAllowed(active, date('2027-02-28T15:00:00Z')), false);
});

test('キャンペーン未取得・休止・期限不明では広告を新規受付しない', () => {
  const now = date('2026-12-19T02:00:00Z');
  for (const stats of [undefined, null, {}, { ...active, campaignPlan: false },
    { campaignPlan: true }, { ...active, campaignUntil: '' },
    { ...active, campaignUntil: '2027-02-31' }, { ...active, campaignUntil: '2027-02-28T12:00Z' }]) {
    assert.equal(mobileAdIntakeAllowed(stats, now), false);
  }
});
