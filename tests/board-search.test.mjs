import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  matchesMemberKeyword,
  matchesRequestKeyword,
  normalizeSearchText,
  scoreRequestKeyword,
  splitSearchKeywords,
} from '../app/board-search.ts';

const boardGame = {
  title: 'ボードゲームで懇親会・チームビルディング',
  description: '神楽坂のボードゲームカフェ。\r\n約900種を揃え、最大30名の貸切・社内懇親会をゲーム選定とルール説明付きでサポートします、ぜひ一度ご相談ください。',
  area: '東京都',
  industryTags: ['会場・ホール', 'イベント企画・運営', 'レジャー・体験'],
  keywords: [],
  authorName: '山田太郎',
  authorCompany: '神楽坂ゲームズ',
  authorBusinessArea: '東京都',
  budgetLabel: '1人3,000円',
  budgetBand: 'under50',
};

const flower = {
  title: 'プリザーブドフラワーのギフト制作',
  description: '開店祝い向けのアレンジを作ります',
  area: '大阪府',
  industryTags: ['花・園芸'],
  keywords: ['プリザーブドフラワー'],
};

const bar = {
  title: 'BARを時間貸ししています',
  description: '渋谷の小さなバーです',
  area: '東京都',
  industryTags: ['飲食'],
  keywords: ['貸切'],
};

const video = {
  title: '動画制作会社を探しています',
  description: '採用向けの短い映像をお願いしたい',
  area: '東京都',
  industryTags: ['映像・写真'],
  keywords: ['採用動画'],
  authorName: '山田太郎',
  authorCompany: '山田工務店',
  authorBusinessArea: '大阪府',
};

test('案件はタイトル・本文・業種・エリア・投稿者名・キーワード・予算で探せる', () => {
  assert.equal(matchesRequestKeyword(video, ''), true);
  assert.equal(matchesRequestKeyword(video, '動画'), true);
  assert.equal(matchesRequestKeyword(video, '採用'), true);
  assert.equal(matchesRequestKeyword(video, '映像'), true);
  assert.equal(matchesRequestKeyword(video, '東京'), true);
  assert.equal(matchesRequestKeyword(video, '山田'), true);
  assert.equal(matchesRequestKeyword(video, '工務店'), true);
  assert.equal(matchesRequestKeyword(video, '採用動画'), true);
  assert.equal(matchesRequestKeyword(boardGame, '1人3,000円'), true);
  assert.equal(matchesRequestKeyword(boardGame, '50万円'), true);
  assert.equal(matchesRequestKeyword(video, '存在しない語'), false);
});

test('ボードゲーム投稿は表記ゆれでもヒットする', () => {
  for (const query of [
    'ボードゲーム',
    'ボートゲーム',
    'ぼーどげーむ',
    'ホードゲーム',
    'ボード ゲーム',
    'ボード　ゲーム',
    'ボード、ゲーム',
    'ボード,ゲーム',
    'チームビルディング',
    'チムビルディング',
    '懇親会チームビルディング',
    'レジャー',
  ]) {
    assert.equal(matchesRequestKeyword(boardGame, query), true, query);
  }
});

test('全角半角・大文字小文字・ひらがなカタカナを同一視する', () => {
  assert.equal(matchesRequestKeyword(bar, 'BAR'), true);
  assert.equal(matchesRequestKeyword(bar, 'bar'), true);
  assert.equal(matchesRequestKeyword(bar, 'ＢＡＲ'), true);
  assert.equal(matchesRequestKeyword(bar, 'ｂａｒ'), true);
  assert.equal(matchesRequestKeyword(boardGame, 'ぼーどげーむ'), true);
  assert.equal(matchesRequestKeyword({ ...boardGame, title: 'イベント企画の相談' }, 'いべんと'), true);
});

test('長音・小書き・ヴァ行・記号の揺れを吸収する', () => {
  const party = { title: 'パーティー会場の手配', description: 'ユーザー向け説明会', industryTags: [], keywords: [] };
  assert.equal(matchesRequestKeyword(party, 'パーティ'), true);
  assert.equal(matchesRequestKeyword(party, 'パーティー'), true);
  assert.equal(matchesRequestKeyword(party, 'ユーザ'), true);
  assert.equal(matchesRequestKeyword(party, 'ユーザー'), true);
  assert.equal(matchesRequestKeyword({ title: 'がっこう向け教材', description: '', industryTags: [], keywords: [] }, 'がつこう'), true);
  assert.equal(matchesRequestKeyword({ title: 'カフェのヴァレンタイン企画', description: '', industryTags: [], keywords: [] }, 'バレンタイン'), true);
  assert.equal(matchesRequestKeyword(boardGame, '懇親会チームビルディング'), true);
  assert.equal(matchesRequestKeyword({ title: 'Web/動画（採用）', description: '', industryTags: [], keywords: [] }, 'Web動画'), true);
  assert.equal(normalizeSearchText('パーティー'), normalizeSearchText('パーティ'));
  assert.equal(normalizeSearchText('ユーザー'), normalizeSearchText('ユーザ'));
});

test('4文字以上の1文字違いは拾い、短い語の誤爆は抑える', () => {
  assert.equal(matchesRequestKeyword(flower, 'プリザーブフラワー'), true);
  assert.equal(matchesRequestKeyword(flower, 'プリザーブドフラワー'), true);
  assert.equal(scoreRequestKeyword(flower, 'プリザーブドフラワー') > scoreRequestKeyword(flower, 'プリザーブフラワー'), true);
  assert.equal(matchesRequestKeyword(boardGame, '寿司'), false);
  assert.equal(matchesRequestKeyword(boardGame, 'リフォーム'), false);
  assert.equal(matchesRequestKeyword(boardGame, 'BAR'), false);
  assert.equal(matchesRequestKeyword(video, '花'), false);
  assert.equal(matchesRequestKeyword({ title: '花火大会の運営', description: '', industryTags: [], keywords: [] }, '花'), true);
  assert.equal(matchesRequestKeyword({ title: 'バス会社を探しています', description: '', industryTags: [], keywords: [] }, 'は'), false);
});

test('スペース区切りはANDで、片方しか無い投稿は落とす', () => {
  assert.deepEqual(splitSearchKeywords('ボード　ゲーム、東京'), ['ボード', 'ゲーム', '東京']);
  assert.equal(matchesRequestKeyword(boardGame, 'ボード ゲーム'), true);
  assert.equal(matchesRequestKeyword({ title: 'ボードゲームカフェ', description: '', industryTags: [], keywords: [] }, 'ボード 寿司'), false);
});

test('keywordsがJSON文字列でも業種タグでも探せる', () => {
  assert.equal(matchesRequestKeyword({ ...boardGame, keywords: '["チームビルディング"]' }, 'チームビルディング'), true);
  assert.equal(matchesRequestKeyword({ ...boardGame, keywords: '[]' }, 'ボードゲーム'), true);
  assert.equal(matchesRequestKeyword(boardGame, 'イベント企画'), true);
});

test('会員検索も同じ表記ゆれで当たる', () => {
  const member = {
    displayName: '佐藤花子',
    nameKana: 'サトウハナコ',
    company: 'パーティー企画ヴァローレ',
    companyKana: 'パーティーキカクヴァローレ',
    positionTitle: '代表',
    venue: '東京会場',
    businessArea: '東京都',
    primaryIndustry: 'イベント企画・運営',
    industries: ['イベント企画・運営'],
    notifyIndustries: ['映像・写真'],
    companyPr: 'ユーザー企業向けの懇親会を手伝います',
    recommendationKeywords: '{"collaboration":["ボードゲーム"],"customer":[]}',
  };
  assert.equal(matchesMemberKeyword(member, 'さとうはなこ'), true);
  assert.equal(matchesMemberKeyword(member, 'パーティ'), true);
  assert.equal(matchesMemberKeyword(member, 'バローレ'), true);
  assert.equal(matchesMemberKeyword(member, 'ユーザ'), true);
  assert.equal(matchesMemberKeyword(member, 'ボートゲーム'), true);
  assert.equal(matchesMemberKeyword(member, '寿司'), false);
  assert.equal(matchesMemberKeyword(member, '東京会場'), false);
});

test('案件検索は投稿者の会場名では当たらない', () => {
  assert.equal(matchesRequestKeyword({ ...boardGame, authorVenue: 'ひるのめぐろ会場' }, 'ひるのめぐろ会場'), false);
});

test('Webとアプリの検索判定が一致する', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(source('../app/board-search.ts'), source('../mobile/src/lib/board-search.ts'));
});
