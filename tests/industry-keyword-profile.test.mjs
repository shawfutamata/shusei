import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { parseIndustryEntries, industryKeywordMatches } from '../mobile/src/lib/industry-keywords.ts';

test('保管前に空欄、改行、字数、ランクの上限をチェックする', () => {
  for (const value of [[''], ['foo\nbar'], ['内'.repeat(41)], ['a','b','c','d','e','f','g']]) {
    assert.equal(parseIndustryEntries(JSON.stringify(value), 6), null);
  }
  assert.equal(parseIndustryEntries('broken', 6), null);
  assert.deepEqual(parseIndustryEntries('["施行管理","楽器の修理","　ＥＣ　","ec"]', 6), ['施行管理','楽器の修理','ＥＣ']);
  assert.deepEqual(parseIndustryEntries('[]', 6), []);
});

test('日本語の部分一致と表記揺れ、英単語境界、短い語の誤爆を抑える', () => {
  assert.equal(industryKeywordMatches(['児童向けの楽器の修理をお願いしたい'], '楽器の修理'), true);
  assert.equal(industryKeywordMatches(['東京都でＥＣ運営'], 'ec'), true);
  assert.equal(industryKeywordMatches(['RECIPE'], 'EC'), false);
  assert.equal(industryKeywordMatches(['花屋'], '花'), false);
  assert.equal(industryKeywordMatches(['花'], '花'), true);
  assert.equal(industryKeywordMatches(['all'], 'all'), false);
});

test('Webとアプリの業種キーワード判定が一致する', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(source('../app/industry-keywords.ts'), source('../mobile/src/lib/industry-keywords.ts'));
});
