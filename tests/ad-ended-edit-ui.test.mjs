// 掲載終了後も自分の広告を編集でき、空き枠があれば編集画面から延長できること。
// 停止した広告は編集も延長もしない。アプリは価格や決済の文言を出さない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const web = readFileSync(new URL('../app/BoardClient.tsx', import.meta.url), 'utf8');
const posts = readFileSync(new URL('../mobile/src/app/posts.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../mobile/src/components/ad-sheet.tsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../db/data.ts', import.meta.url), 'utf8');
const board = readFileSync(new URL('../mobile/src/lib/board-view.ts', import.meta.url), 'utf8');

test('Webは掲載終了後も編集でき、空き枠があれば延長できる', () => {
  assert.match(web, /label: '掲載終了', tone: 'past', editable: true, extendable: true/);
  assert.match(web, /label: '掲載停止中', tone: 'stopped', editable: false, extendable: false/);
  assert.match(web, /state\.editable && <div className="my-ad-actions">/);
  assert.match(web, /state\.extendable && <button type="button" onClick=\{\(\) => openManagedAd\(ad\.id, 'extend'\)\}/);
  assert.match(web, /endedAdEditNote/);
  assert.match(web, /掲載期間の延長（再掲載）/);
  assert.match(web, /state\.tone === 'past' && <div className="ad-extend">/);
  assert.doesNotMatch(web, /label: '掲載終了', tone: 'past', editable: true, extendable: false/);
  assert.doesNotMatch(web, /掲載期間の延長はできません/);
});

test('アプリは掲載終了後も編集・延長でき、価格や決済の文言を足していない', () => {
  assert.match(board, /label: '掲載終了', tone: 'past' as const, editable: true, extendable: true/);
  assert.match(posts, /state\.editable && <View style=\{styles\.adActions\}>/);
  assert.match(posts, /state\.extendable && <Pressable/);
  assert.match(posts, /endedAdEditNote/);
  assert.match(sheet, /state\.editable && <Pressable style=\{styles\.editBtn\}/);
  assert.match(sheet, /state\.extendable && <Pressable style=\{styles\.extendBtn\}/);
  assert.match(sheet, /掲載期間の延長（再掲載）/);
  assert.match(sheet, /state\.tone === 'past' && \(/);
  assert.doesNotMatch(posts, /[0-9],[0-9]{3}円|税込|Stripe|お支払いへ/);
  assert.doesNotMatch(sheet, /[0-9],[0-9]{3}円|税込|Stripe|お支払いへ/);
  assert.doesNotMatch(board, /掲載期間の延長はできません/);
});

test('サーバーは終了日で編集を止めず、終了後も今日から延長でき、他人・停止・削除は拒否する', () => {
  const update = api.slice(api.indexOf('export async function updateAdSlot'), api.indexOf('/** バナーの画像を置く。'));
  assert.match(update, /status IN \('reserved', 'active'\) AND deleted_at = ''/);
  assert.doesNotMatch(update, /end_date >=/);
  assert.match(update, /member_id = \?/);
  const preview = api.slice(api.indexOf('function adExtendFrom'), api.indexOf('export async function extendAdSlot'));
  assert.match(preview, /endDate < now \? now : shiftDate\(endDate, 1\)/);
  assert.doesNotMatch(preview, /掲載が終わった広告は延長できません/);
  assert.match(preview, /掲載を停止している広告は延長できません/);
});
