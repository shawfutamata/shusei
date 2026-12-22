import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesRequestKeyword } from '../app/board-search.ts';

const item = {
  title: '動画制作会社を探しています',
  description: '採用向けの短い映像をお願いしたい',
  area: '東京都',
  industryTags: ['映像・写真'],
  authorName: '山田太郎',
  authorCompany: '山田工務店',
  authorBusinessArea: '大阪府',
};

test('案件はタイトル・本文・業種・エリア・投稿者名で探せる', () => {
  assert.equal(matchesRequestKeyword(item, ''), true);
  assert.equal(matchesRequestKeyword(item, '動画'), true);
  assert.equal(matchesRequestKeyword(item, '採用'), true);
  assert.equal(matchesRequestKeyword(item, '映像'), true);
  assert.equal(matchesRequestKeyword(item, '東京'), true);
  assert.equal(matchesRequestKeyword(item, '山田'), true);
  assert.equal(matchesRequestKeyword(item, '存在しない語'), false);
});
