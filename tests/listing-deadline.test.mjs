import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { isRecruiting, isUnlimitedListingDeadline, listingCardStatusLabel, listingDaysLeftLabel, listingDeadlineLabel, recruitmentStatusLabel, UNLIMITED_LISTING_DEADLINE } from '../app/listing-deadline.ts';

test('募集期限なしは期限なしと表示し、募集中として扱う', () => {
  assert.equal(isUnlimitedListingDeadline(UNLIMITED_LISTING_DEADLINE), true);
  assert.equal(isUnlimitedListingDeadline(''), true);
  assert.equal(isUnlimitedListingDeadline('2026-12-31'), false);
  assert.equal(listingDeadlineLabel(UNLIMITED_LISTING_DEADLINE), '期限なし');
  assert.equal(listingDeadlineLabel('2026-12-31'), '2026/12/31');
  assert.equal(listingDaysLeftLabel(UNLIMITED_LISTING_DEADLINE, 2912088), '募集中');
  assert.equal(listingDaysLeftLabel('2026-12-31', 9), 'あと9日');
  assert.equal(isRecruiting({ status: 'open', deadline: UNLIMITED_LISTING_DEADLINE }, '2026-12-22'), true);
  assert.equal(isRecruiting({ status: 'open', deadline: '2026-12-21' }, '2026-12-22'), false);
  assert.equal(isRecruiting({ status: 'closed', deadline: UNLIMITED_LISTING_DEADLINE }, '2026-12-22'), false);
  assert.equal(recruitmentStatusLabel({ status: 'open', deadline: '2026-12-21' }, '2026-12-22'), '募集終了');
  assert.equal(listingCardStatusLabel({ status: 'open', deadline: UNLIMITED_LISTING_DEADLINE }, '2026-12-22'), '募集中');
  assert.equal(listingCardStatusLabel({ status: 'open', deadline: '' }, '2026-12-22'), '募集中');
  assert.equal(listingCardStatusLabel({ status: 'open', deadline: '2026-12-31' }, '2026-12-22'), '〜12/31まで');
  assert.equal(listingCardStatusLabel({ status: 'open', deadline: '2027-01-05' }, '2026-12-22'), '〜1/5まで');
  assert.equal(listingCardStatusLabel({ status: 'open', deadline: '2026-12-21' }, '2026-12-22'), '募集終了');
  assert.equal(listingCardStatusLabel({ status: 'closed', deadline: '2026-12-31' }, '2026-12-22'), '募集終了');
  assert.equal(isUnlimitedListingDeadline('9999-01-01'), true);
});

test('Webとアプリの募集期限判定が一致する', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(source('../app/listing-deadline.ts'), source('../mobile/src/lib/listing-deadline.ts'));
  assert.equal(source('../app/board-search.ts'), source('../mobile/src/lib/board-search.ts'));
});
