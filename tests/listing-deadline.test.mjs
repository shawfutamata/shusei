import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { isUnlimitedListingDeadline, listingDaysLeftLabel, listingDeadlineLabel, LISTING_NO_EXPIRY_LIMIT, UNLIMITED_LISTING_DEADLINE } from '../app/listing-deadline.ts';

test('累計100件までは期限なしの日付を使い、表示も期限なしにする', () => {
  assert.equal(LISTING_NO_EXPIRY_LIMIT, 100);
  assert.equal(isUnlimitedListingDeadline(UNLIMITED_LISTING_DEADLINE), true);
  assert.equal(isUnlimitedListingDeadline('2026-12-31'), false);
  assert.equal(listingDeadlineLabel(UNLIMITED_LISTING_DEADLINE), '期限なし');
  assert.equal(listingDeadlineLabel('2026-12-31'), '2026/12/31');
  assert.equal(listingDaysLeftLabel(UNLIMITED_LISTING_DEADLINE, 999), '期限なし');
  assert.equal(listingDaysLeftLabel('2026-12-31', 9), 'あと9日');
});

test('Webとアプリの掲載期限判定が一致する', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(source('../app/listing-deadline.ts'), source('../mobile/src/lib/listing-deadline.ts'));
});
