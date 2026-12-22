// 累計100件までの案件が期限切れにならないことを、隔離D1で確かめる。本番には接続しない。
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

  async function post(title) {
    const form = new FormData();
    form.set('intent', 'offer-work');
    form.set('title', title);
    form.set('description', '掲載期限の確認用です');
    return fetch('/api/board', { method: 'POST', headers: { origin: base, cookie }, body: form });
  }

  const first = await post('最初の案件');
  assert.equal(first.status, 201, await first.clone().text());
  const firstId = (await first.json()).id;
  const stored = await db.prepare('SELECT deadline FROM requests WHERE id=?').bind(firstId).first();
  assert.equal(stored.deadline, '9999-12-31');

  const board = await fetch('/api/board', { headers: { cookie } });
  assert.equal(board.status, 200);
  const data = await board.json();
  const listed = data.requests.find((item) => item.id === firstId);
  assert.ok(listed, JSON.stringify(data.requests?.map((item) => item.id)));
  assert.equal(listed.deadline, '9999-12-31');
  assert.equal(listed.status, 'open');
  console.log('PASS 累計100件までの案件は掲載期限なしになり、期限切れ表示にならない');
} finally {
  await mf.dispose();
}
