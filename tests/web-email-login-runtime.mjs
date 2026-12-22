// 隔離した本番ビルドで、Webの一般会員メールログインと審査用固定コードを確かめる。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const memberEmail = `member-${randomBytes(6).toString('hex')}@example.test`;
const pendingEmail = `pending-${randomBytes(6).toString('hex')}@example.test`;
const unknownEmail = `unknown-${randomBytes(6).toString('hex')}@example.test`;
const reviewEmail = `review-${randomBytes(6).toString('hex')}@example.test`;
const reviewCode = String(randomBytes(3).readUIntBE(0, 3) % 1_000_000).padStart(6, '0');
let sent = 0;
let otp = '';

const mf = new Miniflare({
  modulesRoot: root + '/dist/server',
  modules: readdirSync(root + '/dist/server', { recursive: true }).filter((p) => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map((p) => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true },
  d1Databases: { DB: `web-email-login-${randomBytes(4).toString('hex')}` },
  r2Buckets: ['AVATARS'],
  bindings: {
    AUTH_CODE_PEPPER: 'test-pepper',
    RESEND_API_KEY: 'test',
    AUTH_FROM_EMAIL: 'test@example.com',
    GOOGLE_CLIENT_ID: 'fake-client',
    GOOGLE_CLIENT_SECRET: 'fake-secret',
    REVIEW_AUTH_EMAIL: reviewEmail,
    REVIEW_AUTH_CODE: reviewCode,
  },
  outboundService: async (request) => {
    if (new URL(request.url).hostname === 'api.resend.com') {
      sent += 1;
      const body = await request.json();
      otp = body.html.match(/>(\d{6})</)[1];
      return new Response('{}');
    }
    return new Response('Denied', { status: 403 });
  },
});

try {
  const worker = await mf.getWorker();
  const db = await mf.getD1Database('DB');
  const base = (await mf.ready).origin;
  const fetchPath = (path, options = {}) => worker.fetch(base + path, { redirect: 'manual', ...options });
  const post = (path, body, headers = {}) => fetchPath(path, { method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  await fetchPath('/api/mobile/auth/request-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'invalid' }) });
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,?,?)').bind('member', memberEmail, 'Member', 'active', now).run();
  await db.prepare('INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,?,?)').bind('pending', pendingEmail, 'Pending', 'invited', now).run();

  for (const path of ['/login', '/login/member']) {
    const page = await fetchPath(path);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /認証コードを送る/);
  }
  const admin = await fetchPath('/login/member?return_to=%2Fadmin');
  assert.doesNotMatch(await admin.text(), /認証コードを送る|login-code|login-field/);

  const noOrigin = await fetchPath('/api/auth/request-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: memberEmail }) });
  assert.equal(noOrigin.status, 403);
  const wrongOrigin = await post('/api/auth/request-code', { email: memberEmail }, { origin: 'https://evil.example' });
  assert.equal(wrongOrigin.status, 403);
  const refererOk = await fetchPath('/api/auth/request-code', { method: 'POST', headers: { referer: `${base}/login/member`, 'content-type': 'application/json' }, body: JSON.stringify({ email: unknownEmail }) });
  assert.equal(refererOk.status, 200, await refererOk.text());
  assert.equal(sent, 0);

  const unknown = await post('/api/auth/request-code', { email: unknownEmail });
  const unknownBody = await unknown.json();
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknownBody, { ok: true });
  const pending = await post('/api/auth/request-code', { email: pendingEmail });
  assert.equal(pending.status, 200);
  assert.deepEqual(await pending.json(), { ok: true });
  assert.equal(sent, 0, 'unknown and inactive addresses must not receive mail');
  assert.doesNotMatch(JSON.stringify(unknownBody), /登録済み|利用権限|会員/);

  const unknownVerify = await post('/api/auth/session', { email: unknownEmail, code: '123456' });
  assert.equal(unknownVerify.status, 400);
  assert.equal(unknownVerify.headers.get('set-cookie'), null);
  assert.match((await unknownVerify.json()).error, /認証コードが違います/);

  const requested = await post('/api/auth/request-code', { email: memberEmail });
  assert.equal(requested.status, 200, await requested.clone().text());
  assert.deepEqual(await requested.json(), { ok: true });
  assert.equal(sent, 1);
  assert.match(otp, /^\d{6}$/);

  const resend = await post('/api/auth/request-code', { email: memberEmail });
  assert.equal(resend.status, 200, 'rate limit must not reveal membership');
  assert.equal(sent, 1);

  const wrong = await post('/api/auth/session', { email: memberEmail, code: '000000' });
  assert.equal(wrong.status, 400);
  const verified = await post('/api/auth/session', { email: memberEmail, code: otp });
  assert.equal(verified.status, 200, await verified.clone().text());
  const cookie = (verified.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /member_session=/);
  assert.equal((await fetchPath('/', { headers: { cookie } })).status, 200);

  const reviewReq = await post('/api/auth/request-code', { email: reviewEmail });
  assert.equal(reviewReq.status, 200, await reviewReq.text());
  assert.equal(sent, 1, 'review login must not send mail');
  const reviewVerified = await post('/api/auth/session', { email: reviewEmail, code: reviewCode });
  assert.equal(reviewVerified.status, 200, await reviewVerified.clone().text());
  const reviewCookie = (reviewVerified.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await fetchPath('/', { headers: { cookie: reviewCookie } })).status, 200);

  console.log('PASS web email login: member OTP, silent unknown/inactive, origin/referer, rate-limit hide, review fixed code.');
} finally {
  await mf.dispose();
}
