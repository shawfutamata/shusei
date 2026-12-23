// モバイルの掲示板が、Webと同じ見分け方で案件・おすすめ・広告を並べること。
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allowsCredentialedWrite } from '../app/credentialed-write.ts';

const outdir = mkdtempSync(join(tmpdir(), 'mobile-board-'));
await build({
  entryPoints: [resolve('mobile/src/lib/board-view.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: join(outdir, 'board-view.mjs'),
});
const {
  adState, adTone, budgetText, canSendSelfOffer, filterBoard, matchingRecommendationKeyword,
  memberNoLabel, orderBannerAds, pickListAds, planLabel, profileDraftFromStats,
  recommendBoard, workIntentFor, workIntentLabel, workIntentOptions,
} = await import(pathToFileURL(join(outdir, 'board-view.mjs')).href);

const now = Date.parse('2026-12-17T03:00:00Z');
const open = { status: 'open', deadline: '2026-12-31', mine: false, sample: false, budgetBand: 'negotiable', budgetLabel: '', area: '東京都', industryTags: ['内装・リフォーム'], description: '', promoUntil: '', promoIndustry: '' };

const offer = { ...open, id: 'offer', title: '内装を頼みたい', workIntent: 'offer-work' };
const seek = { ...open, id: 'seek', title: '福利厚生を提案します', workIntent: 'seek-work', industryTags: ['人材紹介・派遣'], area: '大阪府' };
const mine = { ...offer, id: 'mine', mine: true, title: '自分の内装' };
const closed = { ...seek, id: 'closed', status: 'closed', title: '終了した仕事' };
const keywordHit = { ...open, id: 'keyword', title: '店舗のホームページ制作', industryTags: ['Webサイト制作'], description: '採用サイトも相談したい' };

const filtered = filterBoard([offer, seek, mine, closed], { status: 'open', intent: 'offer-work', budget: 'all', area: 'pref:東京都', industry: '建設・不動産' }, now);
assert.deepEqual(filtered.shown.map((item) => item.id), ['offer', 'mine']);
assert.equal(workIntentLabel('offer-work'), '仕事を出す');
assert.equal(workIntentLabel(undefined), '仕事を探す');
assert.equal(workIntentOptions['offer-work'].formLabel, '仕事を出す(発注する)');
assert.equal(workIntentOptions['seek-work'].formLabel, '仕事を探す(受注する)');
assert.equal(workIntentFor('project'), 'seek-work');

const words = { collaboration: ['ホームページ'], customer: [] };
assert.equal(matchingRecommendationKeyword(keywordHit, words), 'ホームページ');
const recommended = recommendBoard([keywordHit, offer, mine], ['内装・リフォーム'], words, now);
assert.deepEqual(recommended.recommendedAll.map((item) => item.id), ['keyword', 'offer']);
assert.equal(recommended.ownMatching, 1);
assert.equal(recommendBoard([mine], ['内装・リフォーム'], words, now).recommendFallback, false);

const ads = [
  { id: 'banner', placement: 'banner', industry: '飲食・食品' },
  { id: 'list-fit', placement: 'list', industry: '建設・不動産' },
  { id: 'list-other', placement: 'list', industry: '飲食・食品' },
  { id: 'list-open', placement: 'list', industry: '' },
];
assert.deepEqual(pickListAds(ads, ['内装・リフォーム'], 'all').map((ad) => ad.id), ['list-fit', 'list-other', 'list-open']);
assert.deepEqual(pickListAds(ads, ['内装・リフォーム'], '飲食・食品').map((ad) => ad.id), ['list-fit', 'list-other', 'list-open']);
assert.deepEqual(pickListAds(ads, ['医療・福祉'], 'all').map((ad) => ad.id), ['list-fit', 'list-other', 'list-open']);
assert.equal(orderBannerAds(ads, ['飲食・食品'])[0].id, 'banner');
assert.deepEqual(adState({ status: 'live', startDate: '2026-12-01', endDate: '2026-12-31', title: '看板' }, '2026-12-17'), { label: '掲載中', live: true });
assert.deepEqual(adTone({ status: 'active', startDate: '2026-12-01', endDate: '2026-12-10', title: '終わった看板' }, '2026-12-17'), { label: '掲載終了', tone: 'past', editable: true, extendable: true, live: false });
assert.deepEqual(adTone({ status: 'stopped', startDate: '2026-12-01', endDate: '2026-12-31', title: '止めた看板' }, '2026-12-17'), { label: '掲載停止中', tone: 'stopped', editable: false, extendable: false, live: false });
assert.equal(adTone({ status: 'active', startDate: '2026-12-01', endDate: '2026-12-31', title: '掲載中の看板' }, '2026-12-17').extendable, true);
assert.equal(budgetText({ budgetBand: 'under50', budgetLabel: '初回のみ' }), '〜50万円（初回のみ）');
assert.equal(planLabel('free', false), '無料');
assert.equal(planLabel('free', true), 'スタンダード');
assert.equal(canSendSelfOffer('free', false), false);
assert.equal(canSendSelfOffer('free', true), true);
assert.equal(memberNoLabel(7), 'TSK-0007');

const draft = profileDraftFromStats({ displayName: '鈴木', company: '株式会社襷', primaryIndustry: '内装・リフォーム', notifyIndustries: ['Webサイト制作'] });
assert.equal(draft.displayName, '鈴木');
assert.equal(draft.company, '株式会社襷');
assert.deepEqual(draft.industries, ['内装・リフォーム']);
assert.deepEqual(draft.notifyIndustries, ['Webサイト制作']);

function headers(values) {
  return { get: (name) => values[name.toLowerCase()] ?? null };
}
assert.equal(allowsCredentialedWrite({ url: 'https://tasuki.club/api/recommendation-keywords', headers: headers({ origin: 'https://tasuki.club' }) }), true);
assert.equal(allowsCredentialedWrite({ url: 'https://tasuki.club/api/recommendation-keywords', headers: headers({ origin: 'https://evil.example' }) }), false);
assert.equal(allowsCredentialedWrite({ url: 'https://tasuki.club/api/recommendation-keywords', headers: headers({ authorization: 'Bearer app-token' }) }), true);
assert.equal(allowsCredentialedWrite({ url: 'https://tasuki.club/api/mail/settings', headers: headers({}) }), false);

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });
}
const mobile = files(resolve('mobile/src')).map((path) => readFileSync(path, 'utf8')).join('\n');
for (const phrase of ['困りごと', 'この人を紹介できる', '無料券', 'ガチャ', 'このプランにする', 'Stripe']) {
  assert.equal(mobile.includes(phrase), false, `mobile/src に「${phrase}」が残っています`);
}
const login = readFileSync(resolve('mobile/src/app/index.tsx'), 'utf8');
assert.match(login, /#FFFFFF/);
assert.match(login, /#06C755/);

console.log('mobile board view ok');
