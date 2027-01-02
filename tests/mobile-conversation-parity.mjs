// 実際のAPIを呼ばず、案件フォーム・オファー識別・会話ポーリングの境界を確かめる。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestReportReasons } from '../app/request-policy.ts';
import {
  offerThreadParams, prepareRequestReport, reportMaxLength, reportReasons,
  sameConversationMessages, startConversationPolling, threadPollIntervalMs,
} from '../mobile/src/lib/conversation-parity.ts';

test('異議申し立て: Webと同じ理由。その他は空白を除いて5文字以上、最大1000文字', () => {
  assert.deepEqual(reportReasons, requestReportReasons.map(({ value, label }) => [value, label]));
  assert.equal(prepareRequestReport('', '有効な文字列'), null);
  assert.equal(prepareRequestReport('other', '　   '), null);
  assert.equal(prepareRequestReport('other', '  文字不足　'), null);
  assert.equal(prepareRequestReport('other', 'あ'.repeat(reportMaxLength + 1)), null);
  assert.deepEqual(prepareRequestReport('other', '　詳細の説明です  '), { reason: 'other', details: '詳細の説明です' });
  assert.deepEqual(prepareRequestReport('misleading', ' '), { reason: 'misleading', details: '' });
  assert.equal(prepareRequestReport('other', 'あ'.repeat(reportMaxLength)).details.length, 1000);
});

test('オファー: 同じ案件への別オファーやDMへ飛ばず、広告の接頭辞と権限を維持する', () => {
  const request = { id: 'offer-one', requestId: 'request-one', source: 'request', locked: false };
  const thread = { kind: 'intro', chatId: 'offer-one', key: 'intro:offer-one', requestId: 'request-one', partnerName: 'テスト会員', locked: false };
  const otherThread = { ...thread, chatId: 'offer-two' };
  const ad = { ...request, id: 'ad:offer-one', source: 'ad' };
  const adThread = { ...thread, chatId: 'ad:offer-one', key: 'ad:offer-one', kind: 'ad' };
  assert.deepEqual(offerThreadParams(request, [otherThread, thread, adThread]), { chat: 'offer-one', key: 'intro:offer-one', name: 'テスト会員' });
  assert.deepEqual(offerThreadParams(ad, [thread, adThread]), { chat: 'ad:offer-one', key: 'ad:offer-one', name: 'テスト会員' });
  assert.equal(offerThreadParams(request, [otherThread, adThread]), null);
  assert.equal(offerThreadParams(request, [{ ...thread, kind: 'dm' }]), null);
  assert.equal(offerThreadParams(request, [{ ...thread, locked: true }]), null);
  assert.equal(offerThreadParams({ ...request, locked: true }, [thread]), null);
});

test('ポーリング: 初回と9秒タイマー、処理中は通信を重ねず、失敗後に再取得できる', async () => {
  let callback;
  let calls = 0;
  let clearCalls = 0;
  let resolve;
  let reject;
  let allowed = false;
  const results = [];
  const errors = [];
  const fakeScheduler = {
    setInterval(fn, ms) { assert.equal(ms, threadPollIntervalMs); callback = fn; return 3; },
    clearInterval(handle) { assert.equal(handle, 3); clearCalls++; },
  };
  const stop = startConversationPolling(() => {
    calls++;
    return new Promise((yes, no) => { resolve = yes; reject = no; });
  }, (result) => results.push(result), (error) => errors.push(error), () => allowed, fakeScheduler);
  assert.equal(calls, 0);
  allowed = true;
  const first = callback();
  await callback();
  assert.equal(calls, 1);
  resolve(['一通']);
  await first;
  const second = callback();
  reject(new Error('オフライン'));
  await second;
  assert.match(errors[0].message, /オフライン/);
  const last = callback();
  assert.equal(calls, 3);
  stop();
  resolve(['離脱後に届いた応答']);
  await last;
  await callback();
  assert.equal(calls, 3);
  assert.equal(clearCalls, 1);
  assert.deepEqual(results, [['一通']]);
});

test('描画比較: 同一データで一覧を描き直さず、期限切れ・画像差し替え・本文変更は反映する', () => {
  const message = { id: 'm', body: '内容', createdAt: '2026-12-19', senderName: 'テスト', mine: true, imageUrl: '/sample.png', imageExpired: false };
  assert.equal(sameConversationMessages(null, []), false);
  assert.equal(sameConversationMessages([message], [{ ...message }]), true);
  assert.equal(sameConversationMessages([message], [{ ...message, imageExpired: true }]), false);
  assert.equal(sameConversationMessages([message], [{ ...message, imageUrl: '/sample.png?v=2' }]), false);
  assert.equal(sameConversationMessages([message], [{ ...message, body: '変更後' }]), false);
  assert.equal(sameConversationMessages([message], []), false);
});

test('avatar-only changes do not preserve a stale conversation snapshot',()=>{
 const old=[{id:'msg',body:'fixture',mine:false,createdAt:'now',senderName:'fixture',senderAvatarUrl:'/avatar/old',imageUrl:'',imageExpired:false}];
 assert.equal(sameConversationMessages(old,[{...old[0],senderAvatarUrl:'/avatar/new'}]),false);
});
