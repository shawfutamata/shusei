// 写真のない案件カードは、Webと同じ TASUKI の輪のデフォルト画像と業種アイコンを出す。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { industryIconPaths } from '../app/industry-options.ts';
import { getRequestCoverIndustry, industryCatalog } from '../mobile/src/constants/industries.ts';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const hash = (path) => createHash('sha256').update(readFileSync(new URL(path, import.meta.url))).digest('hex');

assert.equal(getRequestCoverIndustry([]).industry, 'その他');
assert.equal(getRequestCoverIndustry([]).group, 'その他');
assert.equal(getRequestCoverIndustry(['飲食店']).group, '飲食・食品');
assert.equal(getRequestCoverIndustry(['イタリアン']).industry, 'イタリアン');
assert.equal(getRequestCoverIndustry(['イタリアン']).group, '飲食・食品');
assert.equal(getRequestCoverIndustry(['存在しない業種']).group, 'その他');

for (const group of industryCatalog) {
  assert.equal(typeof industryIconPaths[group.name], 'string', `${group.name} のWebアイコンがある`);
}

const webIcons = readdirSync(new URL('../public/icons/industries/', import.meta.url)).filter((name) => name.endsWith('.png')).sort();
const mobileIcons = readdirSync(new URL('../mobile/assets/icons/industries/', import.meta.url)).filter((name) => name.endsWith('.png')).sort();
assert.deepEqual(mobileIcons, webIcons);
for (const name of webIcons) {
  assert.equal(
    hash(`../mobile/assets/icons/industries/${name}`),
    hash(`../public/icons/industries/${name}`),
    `${name} はWebと同じファイル`,
  );
}
assert.equal(hash('../mobile/assets/request-fallback-03b.webp'), hash('../public/request-fallback-03b.webp'));

const css = source('../app/globals.css');
assert.match(css, /request-fallback-03b\.webp/);
assert.match(css, /home-request-cover:not\(\.has-photo\)/);

const cover = source('../mobile/src/components/request-fallback-cover.tsx');
assert.match(cover, /request-fallback-03b\.webp/);
assert.match(cover, /getIndustryIconSource/);
assert.match(cover, /tintColor="#0B4A9E"/);
assert.match(cover, /cover\.industry/);

const cards = source('../mobile/src/components/cards.tsx');
assert.match(cards, /RequestFallbackCover/);
assert.doesNotMatch(cards, /ellipsis-horizontal/);
assert.doesNotMatch(cards, /homeFallback/);

const listCard = source('../mobile/src/components/request-card.tsx');
assert.match(listCard, /RequestFallbackCover/);
assert.match(listCard, /size="thumb"/);
assert.match(cover, /thumb: \{ width: 110, height: 110/);
assert.match(cover, /iconThumb: \{ width: 32, height: 32 \}/);
assert.match(css, /board-listing-card \.need-thumb-fallback/);
assert.match(css, /request-fallback-03b\.webp/);

const detail = source('../mobile/src/app/request\/\[id\]\.tsx');
assert.match(detail, /RequestFallbackCover/);
assert.match(detail, /size="detail"/);

const icons = source('../mobile/src/constants/industry-icons.ts');
for (const group of industryCatalog) {
  assert.match(icons, new RegExp(`'${group.name}'`));
}

console.log('PASS 写真なし案件のデフォルト画像はWebと同じ輪・業種アイコン・ラベルを使う');
