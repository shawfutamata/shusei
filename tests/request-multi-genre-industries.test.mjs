// 案件投稿の業種は、1ジャンルの中だけに閉じず、別ジャンルをまたいで選べること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getIndustryGroup, isIndustry, matchesIndustry } from '../app/industry-options.ts';
import { getIndustryGroup as getMobileIndustryGroup, matchesIndustry as matchesMobileIndustry } from '../mobile/src/constants/industries.ts';

const mixed = ['印刷', 'Webサイト制作', '動画制作'];
assert.equal(mixed.every((tag) => isIndustry(tag)), true);
assert.deepEqual(mixed.map((tag) => getIndustryGroup(tag)?.name), ['デザイン・印刷', 'Web・広告', '映像・写真']);
assert.equal(matchesIndustry(mixed, 'デザイン・印刷'), true);
assert.equal(matchesIndustry(mixed, 'Web・広告'), true);
assert.equal(matchesIndustry(mixed, '映像・写真'), true);
assert.equal(matchesIndustry(mixed, '建設・不動産'), false);
assert.equal(matchesMobileIndustry(mixed, 'デザイン・印刷'), true);
assert.equal(getMobileIndustryGroup('印刷')?.name, 'デザイン・印刷');

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const requestForm = source('../mobile/src/components/request-form.tsx');
assert.match(requestForm, /MobileIndustryPicker/);
assert.doesNotMatch(requestForm, /ChoicePicker label="業種の分類"/);
assert.match(requestForm, /limit=\{3\}/);

const picker = source('../mobile/src/components/mobile-industry-picker.tsx');
assert.match(picker, /別のジャンルからも選べます/);
assert.match(picker, /選んだ業種は切り替えても残ります/);
assert.match(picker, /を外す/);

const webPicker = source('../app/IndustryPicker.tsx');
assert.match(webPicker, /別のジャンルからも選べます/);
assert.match(webPicker, /選んだ業種は切り替えても残ります/);

const board = source('../app/BoardClient.tsx');
assert.match(board, /legend="関連する業種"/);
assert.match(board, /別のジャンルからも選べます/);

for (const path of ['../app/api/board/route.ts', '../app/api/requests/[id]/route.ts']) {
  const route = source(path);
  assert.match(route, /isIndustry\(item\)/);
  assert.doesNotMatch(route, /getIndustryGroup/);
  assert.match(route, /別ジャンルの業種を混ぜても/);
}

console.log('PASS 案件の業種は複数ジャンルをまたいで選べ、保存と絞り込みもジャンル横断で通る');
