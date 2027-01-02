// ビルド済み実ルート＋隔離D1。LINE/メールは呼ばない。
import { Miniflare } from 'miniflare';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve('.');
const bindings = {
  AUTH_CODE_PEPPER: 'test-only', LINE_DATA_POLICY_READY: 'true', LINE_LOGIN_ENABLED: 'true', LINE_SIGNUP_ENABLED: 'true',
  LINE_LOGIN_CHANNEL_ID: 'test-client', LINE_LOGIN_CHANNEL_SECRET: 'test-secret', LINE_PROVIDER_ID: 'test-provider',
  LINE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'), LINE_TOKEN_KEY_VERSION: 'v1',
  LINE_LIFF_ID: '2012557414-abcd1234',
};
const mf = new Miniflare({
  cf: false, modulesRoot: root + '/dist/server',
  modules: readdirSync(root + '/dist/server', { recursive: true }).filter(p => /\.m?js$/.test(p)).sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0).map(p => ({ type: 'ESModule', path: root + '/dist/server/' + p })),
  compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true },
  d1Databases: { DB: 'line-liff-signup' }, r2Buckets: ['AVATARS'], bindings,
  outboundService() { throw new Error('No external service is permitted in this local test'); },
});
try {
  const worker = await mf.getWorker(), db = await mf.getD1Database('DB'), base = (await mf.ready).origin;
  const fetch = (path, options = {}) => worker.fetch(base + path, { redirect: 'manual', ...options });
  const post = (body, extra = {}) => fetch('/api/auth/line/registration', { method: 'POST', headers: { origin: base, 'content-type': 'application/json', 'cf-connecting-ip': extra.ip || 'liff-ip', 'user-agent': extra.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', ...extra.headers }, body: JSON.stringify(body) });
  assert.deepEqual(await (await fetch('/api/auth/line/config')).json(), { login: true, signup: true, liff: true, liffId: bindings.LINE_LIFF_ID });
  const html = await (await fetch('/register')).text();
  assert.match(html, /新規会員登録/);
  assert.doesNotMatch(html, /確認コードを送る/);
  assert.match(await (await fetch('/register?from=line')).text(), /LINE認証の有効期限が切れました/);
  assert.doesNotMatch(html, /static\.line-scdn\.net|liff\/edge/);
  const started = await post({ action: 'start', name: '自分で入力した名前', email: 'liff-own@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true, mailConsent: false });
  assert.equal(started.status, 200, await started.clone().text());
  const body = await started.json();
  assert.match(body.next, /^https:\/\/liff\.line\.me\/2012557414-abcd1234\?t=[a-f0-9]{64}$/);
  const ticket = new URL(body.next).searchParams.get('t');
  const stored = await db.prepare('SELECT token_hash, consumed_at FROM line_signup_handoffs').first();
  assert.notEqual(stored.token_hash, ticket); assert.equal(stored.consumed_at, 0);
  const liff = await fetch('/register/liff?t=' + ticket, { headers: { 'cf-connecting-ip': 'liff-open' } });
  assert.equal(liff.status, 303);
  const authorize = new URL(liff.headers.get('location'));
  assert.equal(authorize.hostname, 'access.line.me'); assert.equal(authorize.searchParams.get('scope'), 'openid');
  assert.match(liff.headers.getSetCookie().join(';'), /line_oauth_browser=/);
  assert.equal((await db.prepare('SELECT consumed_at FROM line_signup_handoffs WHERE token_hash=?').bind(stored.token_hash).first()).consumed_at > 0, true);
  const reused = await fetch('/register/liff?t=' + ticket);
  assert.match(reused.headers.get('location'), /\/register\?login=line_liff/);
  const expiredStart = await post({ action: 'start', name: '期限切れ', email: 'expired-liff@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true }, { ip: 'expired-ip' });
  const expiredTicket = new URL((await expiredStart.json()).next).searchParams.get('t');
  await db.prepare('UPDATE line_signup_handoffs SET expires_at=0 WHERE consumed_at=0').run();
  assert.match((await fetch('/register/liff?t=' + expiredTicket)).headers.get('location'), /login=line_liff/);
  const desktop = await post({ action: 'start', name: 'パソコン', email: 'pc-liff@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true }, { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', ip: 'pc-ip' });
  assert.match((await desktop.json()).next, /^\/api\/auth\/line\/start\?signup=1&draft=/);
  const page = await fetch('/register?login=line_liff');
  assert.match(await page.text(), /LINEアプリへの引き継ぎができませんでした/);
  const { readFileSync } = await import('node:fs');
  const csp = readFileSync(root + '/next.config.ts', 'utf8');
  assert.match(csp, /script-src 'self' 'unsafe-inline'/);
  assert.match(csp, /connect-src 'self'/);
  assert.doesNotMatch(csp, /line-scdn|static\.line-scdn/);
  const liffRoute = readFileSync(root + '/app/register/liff/route.ts', 'utf8');
  assert.doesNotMatch(liffRoute, /liff\.init|static\.line-scdn|@line\/liff/);
  console.log('PASS: built /register skips OTP, mobile LIFF ticket handoff starts openid OAuth without original cookies, replay/expiry return Japanese errors, desktop falls back, CSP stays closed.');
} finally { await mf.dispose(); }
