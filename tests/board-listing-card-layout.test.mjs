// 掲示板の案件カードは、右上を正方形サムネイル、下段右を募集状況とハートにする。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const board = source('../app/BoardClient.tsx');
const css = source('../app/globals.css');
const mobileCard = source('../mobile/src/components/request-card.tsx');
const fallback = source('../mobile/src/components/request-fallback-cover.tsx');

const needCard = board.slice(board.indexOf('const needCard ='), board.indexOf('function showHome()'));
assert.ok(needCard.length > 0, '掲示板の案件カードがある');
assert.match(needCard, /need-thumb-fallback/, '写真なしでも一覧にデフォルト画像を出す');
assert.match(needCard, /IndustryIcon group=\{coverGroup\}/);
const topline = needCard.slice(needCard.indexOf('card-topline'), needCard.indexOf('need-title-button'));
assert.doesNotMatch(topline, /card-top-actions|listingCardStatusLabel|card-heart/, '種類の行に募集状況とハートを置かない');
const foot = needCard.slice(needCard.indexOf('need-foot'));
assert.match(foot, /card-top-actions[\s\S]*listingCardStatusLabel/, '募集状況は投稿者行の右端');
assert.match(foot, /card-heart/, 'ハートは投稿者行にある');

assert.match(css, /\.board-listing-card \.need-row[\s\S]*grid-template-columns:minmax\(0,1fr\) 110px/);
assert.match(css, /\.board-listing-card \.need-thumb-mini \{[^}]*width:110px; height:110px;[^}]*object-fit:cover; object-position:center;[^}]*overflow:hidden/);
assert.match(css, /\.board-listing-card \.need-thumb-fallback \{[^}]*request-fallback-03b\.webp/);
assert.match(css, /\.board-listing-card \.need-foot \{ grid-template-columns:26px minmax\(0,1fr\) auto; \}/);
assert.match(css, /\.board-listing-card \.need-foot b,[\s\S]*text-overflow:ellipsis/);
assert.match(css, /@media \(max-width:360px\) \{[\s\S]*width:104px; height:104px;/);

assert.match(mobileCard, /thumb: \{ width: 110, height: 110/);
assert.match(mobileCard, /contentFit="cover"/);
assert.match(mobileCard, /thumb: \{ width: 110, height: 110, overflow: 'hidden'/);
assert.doesNotMatch(mobileCard, /contentFit="contain"/);
const mobileFoot = mobileCard.slice(mobileCard.indexOf('styles.foot'));
assert.match(mobileFoot, /styles\.actions[\s\S]*listingCardStatusLabel/);
assert.match(mobileCard, /author: \{ flex: 1, minWidth: 0/);
assert.match(mobileCard, /actions: \{ flexShrink: 0/);
assert.match(mobileCard, /name: \{ flexShrink: 1, minWidth: 0/);
assert.match(mobileCard, /company: \{ flex: 1, minWidth: 0/);
const mobileMain = mobileCard.slice(mobileCard.indexOf('styles.main'), mobileCard.indexOf('styles.thumb'));
assert.doesNotMatch(mobileMain, /listingCardStatusLabel|styles\.heart/, '左カラム上部に募集状況とハートを残さない');
assert.match(fallback, /thumb: \{ width: 110, height: 110/);

console.log('PASS 掲示板カードは正方形サムネイル、募集状況とハートは下段右、写真なしはデフォルト画像');
