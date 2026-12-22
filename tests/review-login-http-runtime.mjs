// 本番ビルドのWorkerで、審査用ログインがWebとアプリの既存入口で通ることを確かめる。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const reviewEmail = `review-${randomBytes(6).toString('hex')}@example.test`;
const otherEmail = `member-${randomBytes(6).toString('hex')}@example.test`;
const reviewCode = String(randomBytes(3).readUIntBE(0, 3) % 1_000_000).padStart(6, '0');
let sent = 0;

function start(bindings) {
  return new Miniflare({
    modulesRoot: root + '/dist/server',
    modules: readdirSync(root + '/dist/server', { recursive: true }).filter((p) => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map((p) => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    assets: { directory: root + '/dist/client', runWorkerFirst: true },
    d1Databases: { DB: `review-login-http-${randomBytes(4).toString('hex')}` },
    r2Buckets: ['AVATARS'],
    bindings: {
      AUTH_CODE_PEPPER: 'test-pepper',
      RESEND_API_KEY: 'test',
      AUTH_FROM_EMAIL: 'test@example.com',
      GOOGLE_CLIENT_ID: 'fake-client',
      GOOGLE_CLIENT_SECRET: 'fake-secret',
      ADMIN_EMAILS: reviewEmail,
      ...bindings,
    },
    outboundService: async (request) => {
      if (new URL(request.url).hostname === 'api.resend.com') {
        sent += 1;
        return new Response('{}');
      }
      return new Response('Denied', { status: 403 });
    },
  });
}

async function withServer(bindings, run) {
  sent = 0;
  const mf = start(bindings);
  try {
    const worker = await mf.getWorker();
    const db = await mf.getD1Database('DB');
    const base = (await mf.ready).origin;
    const fetchPath = (path, options = {}) => worker.fetch(base + path, { redirect: 'manual', ...options });
    const post = (path, body) => fetchPath(path, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await run({ db, fetchPath, post });
  } finally {
    await mf.dispose();
  }
}

await withServer({}, async ({ fetchPath, post }) => {
  const login = await fetchPath('/login/member');
  assert.equal(login.status, 200);
  assert.match(await login.text(), /認証コードを送る/);
  const requested = await post('/api/auth/request-code', { email: reviewEmail });
  assert.equal(requested.status, 200, await requested.text());
  assert.equal(sent, 0, 'unknown review address without secrets still does not send mail');
});

await withServer({ REVIEW_AUTH_EMAIL: reviewEmail, REVIEW_AUTH_CODE: reviewCode }, async ({ db, fetchPath, post }) => {
  await fetchPath('/api/mobile/auth/request-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'invalid' }) });
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,?,?)').bind('other', otherEmail, 'Other', 'active', now).run();

  const login = await fetchPath('/login/member');
  assert.equal(login.status, 200);
  assert.match(await login.text(), /認証コードを送る/);
  const admin = await fetchPath('/login/member?return_to=%2Fadmin');
  assert.doesNotMatch(await admin.text(), /認証コードを送る|login-code|login-field/);

  const other = await post('/api/auth/request-code', { email: otherEmail });
  assert.equal(other.status, 200, await other.clone().text());
  assert.equal(sent, 1, 'regular members can request a web email code');

  const requested = await post('/api/auth/request-code', { email: reviewEmail });
  assert.equal(requested.status, 200, await requested.text());
  assert.equal(sent, 1);
  const verified = await post('/api/auth/session', { email: reviewEmail, code: reviewCode });
  assert.equal(verified.status, 200, await verified.clone().text());
  const cookie = (verified.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /member_session=/);
  const home = await fetchPath('/', { headers: { cookie } });
  assert.equal(home.status, 200);

  const mobileReq = await post('/api/mobile/auth/request-code', { email: reviewEmail });
  assert.equal(mobileReq.status, 200, await mobileReq.text());
  assert.equal(sent, 1);
  const mobileVer = await post('/api/mobile/auth/verify-code', { email: reviewEmail, code: reviewCode });
  assert.equal(mobileVer.status, 200, await mobileVer.text());
});

console.log('PASS review login HTTP: member email form always shown, admin stays Google-only, web and mobile review login, regular members can use web email codes.');
