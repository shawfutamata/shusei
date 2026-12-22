// 募集期限を決めない投稿が期限なしになり、期限を過ぎても一覧に残ることを隔離D1で確かめる。本番には接続しない。
import { Miniflare } from 'miniflare';
import { Response, FormData } from 'undici';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const mf = new Miniflare({
  modulesRoot: root + '/dist/server',
  modules: readdirSync(root + '/dist/server', { recursive: true }).filter((p) => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map((p) => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true },
  d1Databases: { DB: 'listing-deadline-test' },
  r2Buckets: ['AVATARS'],
  bindings: { AUTH_CODE_PEPPER: 'test-pepper', GOOGLE_CLIENT_ID: 'fake-client', GOOGLE_CLIENT_SECRET: 'fake-secret' },
  outboundService: async (request) => {
    if (new URL(request.url).hostname === 'oauth2.googleapis.com') {
      return new Response(JSON.stringify({ id_token: 'x.' + Buffer.from(JSON.stringify({ email: 'listing@sites.test', email_verified: true, name: 'Listing Member' })).toString('base64url') + '.x' }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('Denied', { status: 403 });
  },
});

try {
  const worker = await mf.getWorker();
  const db = await mf.getD1Database('DB');
  const base = (await mf.ready).origin;
  const fetch = (path, options = {}) => worker.fetch(base + path, { redirect: 'manual', ...options });
  await fetch('/meeting/missing');
  await fetch('/api/mobile/auth/request-code', { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'invalid' }) });
  await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,avatar_key,created_at,terms_agreed_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind('listing-test', 'listing@sites.test', 'Listing Member', 'Listing Company', 'active', '', new Date().toISOString(), new Date().toISOString()).run();
  const start = await fetch('/api/auth/google/start');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const oauthCookie = start.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
  const callback = await fetch('/api/auth/google/callback?' + new URLSearchParams({ state, code: 'fake' }), { headers: { cookie: oauthCookie } });
  const cookie = callback.headers.get('set-cookie').match(/member_session=[^;]+/)[0];

  async function post(title, deadline) {
    const form = new FormData();
    form.set('intent', 'offer-work');
    form.set('title', title);
    form.set('description', '募集期限の確認用です');
    if (deadline) form.set('deadline', deadline);
    return fetch('/api/board', { method: 'POST', headers: { origin: base, cookie }, body: form });
  }

  const first = await post('最初の案件');
  assert.equal(first.status, 201, await first.clone().text());
  const firstId = (await first.json()).id;
  const stored = await db.prepare('SELECT deadline FROM requests WHERE id=?').bind(firstId).first();
  assert.equal(stored.deadline, '9999-12-31');

  const dated = await post('期限つきの案件', '2020-01-01');
  assert.equal(dated.status, 201, await dated.clone().text());
  const datedId = (await dated.json()).id;

  const board = await fetch('/api/board', { headers: { cookie } });
  assert.equal(board.status, 200);
  const data = await board.json();
  const listed = data.requests.find((item) => item.id === firstId);
  const ended = data.requests.find((item) => item.id === datedId);
  assert.ok(listed, JSON.stringify(data.requests?.map((item) => item.id)));
  assert.ok(ended, '募集期限を過ぎた投稿も一覧に残る');
  assert.equal(listed.deadline, '9999-12-31');
  assert.equal(listed.status, 'open');
  assert.equal(ended.deadline, '2020-01-01');
  console.log('PASS 募集期限なしの投稿は期限なしになり、期限を過ぎた投稿も一覧に残る');
} finally {
  await mf.dispose();
}
