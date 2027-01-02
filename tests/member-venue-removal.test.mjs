// 会員プロフィールの会場名は、画面・初期値・検索から外す。
// 例会アンケートの会場と、業種の「会場・ホール」は別物なので、ここでは見ない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('会員テーブルの会場初期値は空文字', () => {
  const schema = source('../db/schema.ts');
  const data = source('../db/data.ts');
  assert.match(schema, /venue: text\('venue'\)\.notNull\(\)\.default\(''\)/);
  assert.match(data, /venue TEXT NOT NULL DEFAULT ''/);
  assert.doesNotMatch(schema, /ひるのめぐろ会場/);
  assert.doesNotMatch(data, /ひるのめぐろ会場/);
  assert.match(data, /venue: ''/);
});

test('会員の新規作成は会場を空で入れる', () => {
  const data = source('../db/data.ts');
  assert.match(data, /INSERT INTO members \(id, email, display_name, venue, membership_status, activated_at, created_at\)/);
  assert.match(data, /INSERT INTO members \(id, email, display_name, venue, membership_status, membership_source,/);
  // 通常登録と紹介登録は許諾版・日時を末尾に追加しても、会場の値が空文字であることを検証。
  assert.match(data, /INSERT INTO members\s*\(id, email, display_name, venue, membership_status, membership_source, activated_at, created_at, feature_material_consent_version, feature_material_consent_at\)\s*SELECT \?, \?, \?, '', \?, 'lp_signup', \?, \?, \?, \?/);
  assert.match(data, /INSERT INTO members \(id, email, display_name, venue, membership_status, invited_by, activated_at, created_at, feature_material_consent_version, feature_material_consent_at\)\s*VALUES \(\?, \?, \?, '', 'active', \?, \?, \?, \?, \?\)/);
});

test('Webとアプリの会員画面は会場名を出さない', () => {
  const board = source('../app/BoardClient.tsx');
  const profile = source('../app/api/profile/route.ts');
  const received = source('../app/ReceivedIntroductions.tsx');
  const mobileEdit = source('../mobile/src/app/profile-edit.tsx');
  const mobileRequest = source('../mobile/src/app/request/[id].tsx');
  const search = source('../app/board-search.ts');
  const mobileSearch = source('../mobile/src/lib/board-search.ts');

  assert.doesNotMatch(board, /body\.set\('venue'/);
  assert.doesNotMatch(board, /同じ会場/);
  assert.match(profile, /body\.has\('venue'\)/);
  assert.doesNotMatch(received, /introducerVenue/);
  assert.doesNotMatch(mobileEdit, /form\.venue|append\('venue'|所属会場|会場名/);
  assert.doesNotMatch(mobileRequest, /authorVenue/);
  assert.doesNotMatch(search, /item\.authorVenue/);
  assert.doesNotMatch(search, /item\.venue/);
  assert.equal(search, mobileSearch);
});

test('例会アンケートの会場管理は残っている', () => {
  assert.match(source('../db/meetings.ts'), /venue/);
  assert.match(source('../app/admin/meetings/MeetingAdmin.tsx'), /例会名と会場を編集できます/);
  assert.match(source('../app/industry-options.ts'), /会場・ホール/);
});
