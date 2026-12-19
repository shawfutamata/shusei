// 実アカウントに接続せず、相談の入力と表示、プロフィール業種追加の境界を確かめる。
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { resolve } from 'node:path';

const { outputFiles } = await build({
  entryPoints: [resolve('mobile/src/lib/consultation-view.ts')],
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const { consultationInput, consultationIndustryLimit, consultationStatus, customIndustryInput, ownIndustryLimit, toggleIndustry } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

const categories = ['システム開発', '動画制作', 'Webサイト制作'];
assert.deepEqual(toggleIndustry(categories, '内装・リフォーム', consultationIndustryLimit), categories);
assert.deepEqual(toggleIndustry(categories, '動画制作', consultationIndustryLimit), ['システム開発', 'Webサイト制作']);
assert.deepEqual(toggleIndustry(['動画制作'], '内装・リフォーム', consultationIndustryLimit), ['動画制作', '内装・リフォーム']);

assert.deepEqual(consultationInput('  店舗のサイトを作れる方  ', categories, ' 来月から '), {
  ok: true, payload: { title: '店舗のサイトを作れる方', industryTags: categories, details: '来月から' },
});
assert.equal(consultationInput('短い', categories, '').ok, false);
assert.equal(consultationInput('店舗のサイトを作れる方', [], '').ok, false);
assert.equal(consultationInput('店舗のサイトを作れる方', [...categories, '内装・リフォーム'], '').ok, false);
assert.equal(consultationInput('店舗のサイトを作れる方', ['架空の分類'], '').ok, false);
assert.equal(consultationInput('店舗のサイトを作れる方', categories, 'あ'.repeat(801)).payload.details.length, 800);

assert.equal(consultationStatus('closed', 2), '終了');
assert.equal(consultationStatus('introduced', 2), '2人ご紹介');
assert.equal(consultationStatus('new', 0), '運営が探しています');

assert.deepEqual(customIndustryInput('  楽器の修理  ', categories), { ok: true, value: '楽器の修理' });
assert.equal(customIndustryInput('動画制作', categories).ok, false);
assert.equal(customIndustryInput('   ', categories).ok, false);
assert.equal(customIndustryInput('楽器\n修理', categories).ok, false);
assert.equal(customIndustryInput('あ'.repeat(41), categories).ok, false);
const fullProfile = ['システム開発', '動画制作', 'Webサイト制作', '楽器の修理', 'パン工房', '信号機工事'];
assert.equal(customIndustryInput('温室施工', fullProfile).ok, false);
assert.deepEqual(toggleIndustry(fullProfile, '温室施工', ownIndustryLimit), fullProfile);
assert.equal(customIndustryInput('温室施工', toggleIndustry(fullProfile, 'パン工房', ownIndustryLimit)).ok, true);

console.log('mobile consultation history and industry selection: 18 checks passed');
