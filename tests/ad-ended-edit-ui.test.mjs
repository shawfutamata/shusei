// 掲載終了後も自分の広告を編集できる入口が、Webとアプリの両方にあること。
// 延長ボタンは掲載終了後に出さない。停止した広告は編集も延長もしない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const web = readFileSync(new URL('../app/BoardClient.tsx', import.meta.url), 'utf8');
const posts = readFileSync(new URL('../mobile/src/app/posts.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../mobile/src/components/ad-sheet.tsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../db/data.ts', import.meta.url), 'utf8');

test('Webは掲載終了後も編集でき、延長は掲載中だけ', () => {
  assert.match(web, /label: '掲載終了', tone: 'past', editable: true, extendable: false/);
  assert.match(web, /label: '掲載停止中', tone: 'stopped', editable: false, extendable: false/);
  assert.match(web, /state\.editable && <div className="my-ad-actions">/);
  assert.match(web, /state\.extendable && <button type="button" onClick=\{\(\) => openManagedAd\(ad\.id, 'extend'\)\}/);
  assert.match(web, /endedAdEditNote/);
  assert.doesNotMatch(web, /label: '掲載終了', tone: 'past', editable: false/);
});

test('アプリは掲載終了後も編集でき、価格や決済の文言を足していない', () => {
  assert.match(posts, /state\.editable && <View style=\{styles\.adActions\}>/);
  assert.match(posts, /state\.extendable && <Pressable/);
  assert.match(posts, /endedAdEditNote/);
  assert.match(sheet, /state\.editable && <Pressable style=\{styles\.editBtn\}/);
  assert.match(sheet, /state\.extendable && <Pressable style=\{styles\.extendBtn\}/);
  assert.doesNotMatch(posts, /[0-9],[0-9]{3}円|税込|Stripe|お支払いへ/);
  assert.doesNotMatch(sheet, /[0-9],[0-9]{3}円|税込|Stripe|お支払いへ/);
});

test('サーバーは終了日で編集を止めず、他人・停止・削除は拒否する条件を残す', () => {
  const update = api.slice(api.indexOf('export async function updateAdSlot'), api.indexOf('/** バナーの画像を置く。'));
  assert.match(update, /status IN \('reserved', 'active'\) AND deleted_at = ''/);
  assert.doesNotMatch(update, /end_date >=/);
  assert.match(update, /member_id = \?/);
});
