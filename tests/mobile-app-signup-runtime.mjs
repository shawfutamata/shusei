// アプリ起点の新規登録。Google/LINEともワンタイムコードで戻し、通常のWeb登録は変えない。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
let googleEmail = 'app-google-new@example.com';
let nonce = '';
let challenge = '';
let lineSubject = `U${'c'.repeat(32)}`;
const tokens = new Map();
const bindings = {
  AUTH_CODE_PEPPER: 'test-pepper',
  GOOGLE_CLIENT_ID: 'fake-client',
  GOOGLE_CLIENT_SECRET: 'fake-secret',
  LINE_DATA_POLICY_READY: 'true',
  LINE_LOGIN_ENABLED: 'true',
  LINE_SIGNUP_ENABLED: 'true',
  LINE_LOGIN_CHANNEL_ID: 'test-client',
  LINE_LOGIN_CHANNEL_SECRET: 'test-secret',
  LINE_PROVIDER_ID: 'test-provider',
  LINE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  LINE_TOKEN_KEY_VERSION: 'v1',
  LINE_LIFF_ID: '2012557414-abcd1234',
};
const mf = new Miniflare({
  modulesRoot: root + '/dist/server',
  modules: readdirSync(root + '/dist/server', { recursive: true }).filter((p) => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map((p) => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true },
  d1Databases: { DB: 'mobile-app-signup' },
  r2Buckets: ['AVATARS'],
  bindings,
  outboundService: async (request) => {
    const url = new URL(request.url);
    if (url.hostname === 'oauth2.googleapis.com') {
      return Response.json({ id_token: `x.${Buffer.from(JSON.stringify({ email: googleEmail, email_verified: true, name: 'App Google' })).toString('base64url')}.x` });
    }
    if (url.hostname !== 'api.line.me') return new Response('Denied', { status: 403 });
    if (url.pathname.endsWith('/token') && url.pathname.includes('/v2.1/')) {
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('redirect_uri'), 'https://tasuki.club/api/auth/line/callback');
      assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'), challenge);
      const access = `fake-access-${tokens.size + 1}`;
      tokens.set(access, lineSubject);
      tokens.set(`fake-id-${tokens.size}`, lineSubject);
      return Response.json({ id_token: `fake-id-${tokens.size}`, access_token: access, expires_in: 3600 });
    }
    if (url.pathname.endsWith('/verify') && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('nonce'), nonce);
      return Response.json({ iss: 'https://access.line.me', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), nonce, sub: lineSubject });
    }
    if (url.pathname.endsWith('/verify')) return Response.json({ client_id: 'test-client', expires_in: 3600, scope: 'openid' });
    if (url.pathname.endsWith('/userinfo')) return Response.json({ sub: lineSubject });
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
  const jar = (response) => response.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
  const postJson = (path, body, extra = {}) => fetch(path, { method: 'POST', headers: { origin: base, 'content-type': 'application/json', 'cf-connecting-ip': extra.ip || 'app-signup', 'user-agent': extra.ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', ...extra.headers }, body: JSON.stringify(body) });

  const webRegister = await fetch('/register');
  assert.equal(webRegister.status, 200);
  const webHtml = await webRegister.text();
  assert.match(webHtml, /新規会員登録/);
  assert.doesNotMatch(webHtml, /client=app/);

  const broken = await fetch('/register?client=app&app_state=too-short');
  assert.equal(broken.status, 200);
  assert.doesNotMatch(await broken.text(), /app_state=too-short/);

  const state = appState(1);
  const appRegister = await fetch(`/register?client=app&app_state=${state}`);
  assert.equal(appRegister.status, 200);
  const appHtml = await appRegister.text();
  assert.match(appHtml, /新規会員登録/);

  const draftResponse = await postJson('/api/register', { action: 'draft', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', authProvider: 'google' });
  assert.equal(draftResponse.status, 200, await draftResponse.clone().text());
  const draft = (await draftResponse.json()).draft;
  const googleStart = await fetch(`/api/auth/google/start?signup=1&draft=${draft}&client=app&app_state=${state}`);
  assert.equal(googleStart.status, 307);
  const googleAuthorize = new URL(googleStart.headers.get('location'));
  assert.equal(googleAuthorize.origin, 'https://accounts.google.com');
  const googleCallback = await fetch(`/api/auth/google/callback?state=${googleAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(googleStart) } });
  assert.equal(googleCallback.status, 303);
  const googleBack = new URL(googleCallback.headers.get('location'));
  assert.equal(googleBack.protocol, 'memberhub:');
  assert.equal(googleBack.hostname, 'auth');
  assert.equal(googleBack.searchParams.get('state'), state);
  assert.equal(googleCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=')), false);
  const googleCode = googleBack.searchParams.get('code');
  const googleSession = await postJson('/api/mobile/auth/oauth-exchange', { code: googleCode, state });
  assert.equal(googleSession.status, 200, await googleSession.clone().text());
  assert.equal((await googleSession.json()).user.email, googleEmail);
  assert.equal((await db.prepare('SELECT email FROM members WHERE email=?').bind(googleEmail).first()).email, googleEmail);

  googleEmail = 'web-google-new@example.com';
  const webDraftResponse = await postJson('/api/register', { action: 'draft', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', authProvider: 'google' }, { ip: 'web-google' });
  const webDraft = (await webDraftResponse.json()).draft;
  const webGoogleStart = await fetch(`/api/auth/google/start?signup=1&draft=${webDraft}`);
  const webGoogleAuthorize = new URL(webGoogleStart.headers.get('location'));
  const webGoogleCallback = await fetch(`/api/auth/google/callback?state=${webGoogleAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(webGoogleStart) } });
  assert.match(webGoogleCallback.headers.get('location'), /\/register\/complete/);
  assert.ok(webGoogleCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=') && !item.includes('Max-Age=0')));

  const mixed = await fetch(`/api/auth/google/start?client=app&app_state=${appState(2)}&signup=1`);
  assert.equal(new URL(mixed.headers.get('location')).searchParams.get('error'), 'failed');

  const lineState = appState(3);
  const lineStartBody = await postJson('/api/auth/line/registration', {
    action: 'start', name: 'アプリからLINE', email: 'app-line-new@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true, client: 'app', appState: lineState,
  }, { ip: 'app-line', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  assert.equal(lineStartBody.status, 200, await lineStartBody.clone().text());
  const lineNext = await lineStartBody.json();
  assert.match(lineNext.next, /^https:\/\/liff\.line\.me\/2012557414-abcd1234\?t=[a-f0-9]{64}$/);
  const stored = await db.prepare('SELECT app_state FROM line_signup_drafts WHERE id=?').bind(lineNext.draftId).first();
  assert.equal(stored.app_state, lineState);
  const ticket = new URL(lineNext.next).searchParams.get('t');
  const liff = await fetch('/register/liff?t=' + ticket, { headers: { 'cf-connecting-ip': 'liff-app' } });
  assert.equal(liff.status, 303);
  const lineAuthorize = new URL(liff.headers.get('location'));
  assert.equal(lineAuthorize.hostname, 'access.line.me');
  nonce = lineAuthorize.searchParams.get('nonce');
  challenge = lineAuthorize.searchParams.get('code_challenge');
  const lineCallback = await fetch(`/api/auth/line/callback?state=${lineAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: jar(liff) } });
  assert.equal(lineCallback.status, 303);
  const returnPage = new URL(lineCallback.headers.get('location'), base);
  assert.equal(returnPage.pathname, '/register/app-return');
  assert.equal(returnPage.searchParams.get('state'), lineState);
  assert.equal(lineCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=')), false);
  const lineCode = returnPage.searchParams.get('code');
  assert.match(lineCode, /^[A-Za-z0-9_-]{43,128}$/);
  const interstitial = await fetch(returnPage.pathname + returnPage.search);
  assert.equal(interstitial.status, 200);
  const interstitialHtml = await interstitial.text();
  assert.match(interstitialHtml, /TASUKIアプリを開く/);
  assert.match(interstitialHtml, /登録が完了しました/);
  assert.match(interstitialHtml, /memberhub:\/\/auth/);
  assert.match(interstitialHtml, new RegExp(lineCode));
  const lineSession = await postJson('/api/mobile/auth/oauth-exchange', { code: lineCode, state: lineState });
  assert.equal(lineSession.status, 200, await lineSession.clone().text());
  assert.equal((await lineSession.json()).user.email, 'app-line-new@example.com');

  lineSubject = `U${'d'.repeat(32)}`;
  const webLine = await postJson('/api/auth/line/registration', {
    action: 'start', name: 'ウェブLINE', email: 'web-line-new@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true,
  }, { ip: 'web-line' });
  assert.equal(webLine.status, 200, await webLine.clone().text());
  const webLineBody = await webLine.json();
  assert.equal(webLineBody.next, `/api/auth/line/start?signup=1&draft=${webLineBody.draftId}`);
  assert.equal((await db.prepare('SELECT app_state FROM line_signup_drafts WHERE id=?').bind(webLineBody.draftId).first()).app_state, '');
  const webLineStart = await fetch(webLineBody.next, { headers: { cookie: jar(webLine), 'cf-connecting-ip': 'web-line-start' } });
  const webLineAuthorize = new URL(webLineStart.headers.get('location'));
  nonce = webLineAuthorize.searchParams.get('nonce');
  challenge = webLineAuthorize.searchParams.get('code_challenge');
  const webLineCallback = await fetch(`/api/auth/line/callback?state=${webLineAuthorize.searchParams.get('state')}&code=fake`, { headers: { cookie: `${jar(webLine)}; ${jar(webLineStart)}` } });
  assert.match(webLineCallback.headers.get('location'), /\/register\/complete/);
  assert.ok(webLineCallback.headers.getSetCookie().some((item) => item.startsWith('member_session=') && !item.includes('Max-Age=0')));

  const badIntent = await postJson('/api/auth/line/registration', {
    action: 'start', name: '不正', email: 'bad-app-state@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true, client: 'app', appState: 'short',
  }, { ip: 'bad-intent' });
  assert.equal(badIntent.status, 400);

  const oauth = readFileSync(root + '/mobile/src/lib/oauth.ts', 'utf8');
  assert.match(oauth, /openAuthSessionAsync/);
  assert.match(oauth, /registerFromApp/);
  console.log('PASS: app-origin Google/LINE signup returns a one-time code, LIFF shows the open-app button, and ordinary web signup stays on /register/complete.');
} finally {
  await mf.dispose();
}
