// アプリのGoogle/LINEログイン。既存のWebコールバックURLのまま、ワンタイムコードでアプリへ戻す。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const subject = `U${'a'.repeat(32)}`;
let email = 'member@example.com';
let nonce = '';
let challenge = '';
const tokens = new Map();
const bindings = {
  AUTH_CODE_PEPPER: 'test-pepper',
  GOOGLE_CLIENT_ID: 'fake-client',
  GOOGLE_CLIENT_SECRET: 'fake-secret',
  LINE_DATA_POLICY_READY: 'true',
  LINE_LOGIN_ENABLED: 'true',
  LINE_LOGIN_CHANNEL_ID: 'test-client',
  LINE_LOGIN_CHANNEL_SECRET: 'test-secret',
  LINE_PROVIDER_ID: 'test-provider',
  LINE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  LINE_TOKEN_KEY_VERSION: 'v1',
};
const mf = new Miniflare({
  modulesRoot: root + '/dist/server',
  modules: readdirSync(root + '/dist/server', { recursive: true }).filter((p) => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map((p) => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true },
  d1Databases: { DB: 'mobile-oauth' },
  r2Buckets: ['AVATARS'],
  bindings,
  outboundService: async (request) => {
    const url = new URL(request.url);
    if (url.hostname === 'oauth2.googleapis.com') {
      return Response.json({ id_token: `x.${Buffer.from(JSON.stringify({ email, email_verified: true, name: 'Member' })).toString('base64url')}.x` });
    }
    if (url.hostname !== 'api.line.me') return new Response('Denied', { status: 403 });
    if (url.pathname.endsWith('/token')) {
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('redirect_uri'), 'https://tasuki.club/api/auth/line/callback');
      assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'), challenge);
      const access = `fake-access-${tokens.size + 1}`;
      tokens.set(access, subject);
      tokens.set(`fake-id-${tokens.size}`, subject);
      return Response.json({ id_token: `fake-id-${tokens.size}`, access_token: access, expires_in: 3600 });
    }
    if (url.pathname.endsWith('/verify') && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('nonce'), nonce);
      return Response.json({ iss: 'https://access.line.me', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), nonce, sub: subject });
    }
    if (url.pathname.endsWith('/verify')) {
      return Response.json({ client_id: 'test-client', expires_in: 3600, scope: 'openid' });
    }
    if (url.pathname.endsWith('/userinfo')) return Response.json({ sub: subject });
    throw new Error(`unmocked LINE path ${url.pathname}`);
  },
});

function appState(n) {
  return `appstate${String(n).padStart(35, '0')}`;
}

try {
  const worker = await mf.getWorker();
  const db = await mf.getD1Database('DB');
  const base = (await mf.ready).origin;
  const fetch = (path, options = {}) => worker.fetch(base + path, { redirect: 'manual', ...options });
  const post = (path, body) => fetch(path, { method: 'POST', headers: { origin: base, 'content-type': 'application/json', 'cf-connecting-ip': 'mobile-oauth' }, body: JSON.stringify(body) });
  const jar = (response) => response.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
  await post('/api/mobile/auth/request-code', { email: 'not-an-email' });
  await db.prepare('INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,?,?)').bind('existing', email, 'Existing', 'active', new Date().toISOString()).run();

  const webStart = await fetch('/api/auth/google/start?return_to=' + encodeURIComponent('/?tab=mypage'));
  assert.equal(webStart.status, 307);
  const webAuthorize = new URL(webStart.headers.get('location'));
  assert.equal(webAuthorize.origin, 'https://accounts.google.com');
  const webRedirect = new URL(webAuthorize.searchParams.get('redirect_uri'));
  assert.equal(webRedirect.pathname, '/api/auth/google/callback');
  assert.doesNotMatch(webRedirect.toString(), /memberhub/);
  const webCallback = await fetch(`/api/auth/google/callback?state=${webAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(webStart) } });
  assert.equal(webCallback.headers.get('location'), `${base}/?tab=mypage`);
  assert.ok(webCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=') && !item.includes('Max-Age=0')));

  const state = appState(1);
  const mobileStart = await fetch(`/api/auth/google/start?client=app&app_state=${state}&return_to=${encodeURIComponent('https://evil.example/phish')}`);
  assert.equal(mobileStart.status, 307);
  const mobileAuthorize = new URL(mobileStart.headers.get('location'));
  assert.equal(new URL(mobileAuthorize.searchParams.get('redirect_uri')).pathname, '/api/auth/google/callback');
  assert.doesNotMatch(mobileAuthorize.toString(), /memberhub|evil\.example/);
  const mobileCallback = await fetch(`/api/auth/google/callback?state=${mobileAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(mobileStart) } });
  assert.equal(mobileCallback.status, 303);
  const back = new URL(mobileCallback.headers.get('location'));
  assert.equal(back.protocol, 'memberhub:');
  assert.equal(back.hostname, 'auth');
  assert.equal(back.searchParams.get('state'), state);
  assert.equal(mobileCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=')), false);
  const code = back.searchParams.get('code');
  assert.match(code, /^[A-Za-z0-9_-]{43,128}$/);
  const stored = await db.prepare('SELECT ciphertext, app_state_hash FROM mobile_oauth_handoffs').all();
  assert.equal(stored.results.length, 1);
  assert.equal(String(stored.results[0].ciphertext).includes(code), false);
  assert.equal(String(stored.results[0].ciphertext).includes(state), false);
  assert.notEqual(stored.results[0].app_state_hash, state);
  const wrong = await post('/api/mobile/auth/oauth-exchange', { code, state: appState(9) });
  assert.equal(wrong.status, 400);
  const exchanged = await post('/api/mobile/auth/oauth-exchange', { code, state });
  assert.equal(exchanged.status, 200, await exchanged.clone().text());
  const session = await exchanged.json();
  assert.notEqual(session.token, code);
  assert.equal(session.user.email, email);
  assert.equal((await post('/api/mobile/auth/oauth-exchange', { code, state })).status, 400);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM mobile_oauth_handoffs').first()).n, 0);
  const authed = await fetch('/api/mobile/auth/session', { headers: { authorization: `Bearer ${session.token}` } });
  assert.equal(authed.status, 200);

  const rejected = await fetch('/api/auth/google/start?client=app&app_state=too-short');
  assert.equal(rejected.status, 303);
  assert.equal(new URL(rejected.headers.get('location')).searchParams.get('error'), 'failed');
  assert.equal(new URL(rejected.headers.get('location')).searchParams.get('state'), null);
  email = 'unknown@example.com';
  const unknownState = appState(2);
  const unknownStart = await fetch(`/api/auth/google/start?client=app&app_state=${unknownState}`);
  const unknownAuthorize = new URL(unknownStart.headers.get('location'));
  const unknownCallback = await fetch(`/api/auth/google/callback?state=${unknownAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(unknownStart) } });
  const unknownBack = new URL(unknownCallback.headers.get('location'));
  assert.equal(unknownBack.protocol, 'memberhub:');
  assert.equal(unknownBack.searchParams.get('error'), 'notmember');
  assert.equal(unknownBack.searchParams.get('code'), null);
  email = 'member@example.com';

  assert.deepEqual(await (await fetch('/api/auth/line/config')).json(), { login: true, signup: false, liff: false, liffId: '' });
  const lineState = appState(3);
  const lineStart = await fetch(`/api/auth/line/start?client=app&app_state=${lineState}&return_to=${encodeURIComponent('https://evil.example')}`, { headers: { 'cf-connecting-ip': 'line-mobile-1' } });
  assert.equal(lineStart.status, 303);
  const lineAuthorize = new URL(lineStart.headers.get('location'));
  assert.equal(lineAuthorize.origin, 'https://access.line.me');
  assert.equal(lineAuthorize.searchParams.get('redirect_uri'), 'https://tasuki.club/api/auth/line/callback');
  assert.doesNotMatch(lineAuthorize.toString(), /memberhub|evil\.example/);
  nonce = lineAuthorize.searchParams.get('nonce');
  challenge = lineAuthorize.searchParams.get('code_challenge');
  const unlinked = await fetch(`/api/auth/line/callback?state=${lineAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(lineStart) } });
  const unlinkedBack = new URL(unlinked.headers.get('location'));
  assert.equal(unlinkedBack.protocol, 'memberhub:');
  assert.equal(unlinkedBack.searchParams.get('error'), 'line_unlinked');
  assert.equal(unlinked.headers.getSetCookie().some((item) => item.startsWith('member_session=')), false);

  await db.prepare('INSERT INTO line_accounts(member_id,provider_id,line_user_id,display_name,linked_at,consent_version) VALUES(?,?,?,?,?,?)').bind('existing', 'test-provider', subject, '', new Date().toISOString(), 'consent').run();
  const linkedState = appState(4);
  const linkedStart = await fetch(`/api/auth/line/start?client=app&app_state=${linkedState}`, { headers: { 'cf-connecting-ip': 'line-mobile-2' } });
  const linkedAuthorize = new URL(linkedStart.headers.get('location'));
  nonce = linkedAuthorize.searchParams.get('nonce');
  challenge = linkedAuthorize.searchParams.get('code_challenge');
  const linked = await fetch(`/api/auth/line/callback?state=${linkedAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(linkedStart) } });
  const linkedBack = new URL(linked.headers.get('location'));
  assert.equal(linkedBack.protocol, 'memberhub:');
  assert.equal(linkedBack.searchParams.get('state'), linkedState);
  assert.equal(linked.headers.getSetCookie().some((item) => item.startsWith('member_session=')), false);
  const lineCode = linkedBack.searchParams.get('code');
  const lineSession = await post('/api/mobile/auth/oauth-exchange', { code: lineCode, state: linkedState });
  assert.equal(lineSession.status, 200, await lineSession.clone().text());
  const lineBody = await lineSession.json();
  assert.equal((await fetch('/api/mobile/auth/session', { headers: { authorization: `Bearer ${lineBody.token}` } })).status, 200);

  const webLine = await fetch('/api/auth/line/start?return_to=' + encodeURIComponent('https://evil.example'), { headers: { 'cf-connecting-ip': 'line-web' } });
  const webLineAuthorize = new URL(webLine.headers.get('location'));
  nonce = webLineAuthorize.searchParams.get('nonce');
  challenge = webLineAuthorize.searchParams.get('code_challenge');
  const webLineCallback = await fetch(`/api/auth/line/callback?state=${webLineAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(webLine) } });
  assert.equal(webLineCallback.headers.get('location'), `${base}/`);
  assert.ok(webLineCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=') && !item.includes('Max-Age=0')));

  console.log('PASS mobile Google/LINE login reuses web callbacks, exchanges a one-time code, and leaves web login unchanged.');
} finally {
  await mf.dispose();
}
