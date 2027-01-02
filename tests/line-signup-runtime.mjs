// 隔離D1・偽Resend・ブラウザ内の偽APIのみ。本番会員や実メール、LINE APIには触れない。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
const dir = mkdtempSync(join(tmpdir(), 'tasuki-line-signup-'));
await build({ entryPoints: [resolve('tests/line-signup-worker.ts')], outfile: join(dir, 'worker.js'), bundle: true, format: 'esm', platform: 'node', alias: { 'next/server': 'vinext/shims/server' }, external: ['cloudflare:workers'], tsconfig: resolve('tsconfig.json'), define: { 'import.meta.env.DEV': 'false' } });
const bindings = { AUTH_CODE_PEPPER: 'fake-test-pepper', LINE_DATA_POLICY_READY: 'true', LINE_LOGIN_ENABLED: 'true', LINE_SIGNUP_ENABLED: 'true', LINE_LOGIN_CHANNEL_ID: 'fake-client', LINE_LOGIN_CHANNEL_SECRET: 'fake-secret', LINE_PROVIDER_ID: 'fake-provider', LINE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString('base64'), LINE_TOKEN_KEY_VERSION: 'test-v1', LINE_LIFF_ID: '2012557414-abcd1234' };
const mails = [];
const options = { modules: true, modulesRoot: dir, scriptPath: join(dir, 'worker.js'), compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], d1Databases: { DB: 'signup-test' }, r2Buckets: ['AVATARS'], bindings, outboundService: async request => {
  mails.push(request.url); return new Response('{}', { status: 500 });
} };
const mf = new Miniflare(options);
try {
  const worker = await mf.getWorker(), db = await mf.getD1Database('DB'), base = (await mf.ready).origin;
  const call = async (action, data = {}) => { const r = await worker.fetch('https://test.example/', { method: 'POST', body: JSON.stringify({ action, ...data }) }); return { status: r.status, body: await r.json() }; };
  const good = async (action, data = {}) => { const r = await call(action, data); assert.equal(r.status, 200, JSON.stringify(r)); return r.body; };
  const input = { name: '本人の入力名', email: 'new@example.com', consent: true, featureMaterialConsentVersion: '2027-01-02-v1', lineConsent: true };
  await good('init');
  assert.deepEqual(await (await worker.fetch(base + '/api/auth/line/config')).json(), { login: true, signup: true, liff: true, liffId: bindings.LINE_LIFF_ID });
  for (const extra of [{ consent: false }, { featureMaterialConsentVersion: '' }, { lineConsent: false }, { name: '' }, { name: 'a'.repeat(121) }, { email: 'invalid' }, { invite: 'x'.repeat(17) }]) assert.equal((await call('start', { ...input, ...extra })).status, 400);
  assert.equal(mails.length, 0, 'invalid input never mails');
  await db.prepare("INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES('existing','Existing@Example.com','既存会員','active',?)").bind(new Date().toISOString()).run();
  assert.match((await call('start', { ...input, email: ' EXISTING@example.com ' })).body.error, /登録済み/);
  assert.equal(mails.length, 0, 'existing account never overwritten or merged');
  const draft = await good('start', input);
  const stored = await db.prepare('SELECT * FROM line_signup_drafts WHERE id=?').bind(draft.draftId).first();
  assert.equal(stored.name, input.name); assert.equal(stored.email, input.email); assert.equal(stored.mail_consent, 0); assert.equal(stored.feature_material_consent_version,'2027-01-02-v1');
  assert.notEqual(stored.browser_hash, draft.browserToken); assert.equal(stored.code_hash, ''); assert.ok(stored.verified_at > 0);
  assert.equal(stored.expires_at - stored.requested_at, 1200000);
  const profile = await good('verified', draft);
  assert.equal(profile.name, input.name); assert.equal(profile.email, input.email); assert.equal(profile.mailConsent, false);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM members').first()).n, 1, 'draft alone does not create membership');
  assert.equal(await good('verified', { ...draft, browserToken: '' }), null, 'missing browser cannot pass public check');
  assert.equal(await good('verified', { ...draft, browserToken: '1'.repeat(64) }), null);
  assert.deepEqual(await good('verified', { draftId: draft.draftId }), profile, 'trusted callback may omit browser');
  const issued = await good('issue', draft);
  assert.match(issued.ticket, /^[a-f0-9]{64}$/);
  const handoff = await db.prepare('SELECT * FROM line_signup_handoffs WHERE draft_id=?').bind(draft.draftId).first();
  assert.notEqual(handoff.token_hash, issued.ticket); assert.match(handoff.token_hash, /^[a-f0-9]{64}$/);
  assert.equal(handoff.expires_at - handoff.created_at, 600000);
  const consumed = await Promise.all(Array.from({ length: 8 }, () => call('consume', issued)));
  assert.equal(consumed.filter(r => r.body.draftId === draft.draftId).length, 1, 'handoff ticket is single use');
  assert.equal((await call('consume', issued)).body.draftId, null, 'replayed ticket rejected');
  const again = await good('issue', draft);
  await db.prepare('UPDATE line_signup_handoffs SET expires_at=0 WHERE draft_id=?').bind(draft.draftId).run();
  assert.equal((await call('consume', again)).body.draftId, null, 'expired ticket rejected');
  assert.equal((await good('ticketFromUrl', { url: `https://tasuki.club/register/liff?t=${'a'.repeat(64)}` })).ticket, 'a'.repeat(64));
  assert.equal((await good('ticketFromUrl', { url: `https://tasuki.club/register/liff?liff.state=${encodeURIComponent('?t=' + 'b'.repeat(64))}` })).ticket, 'b'.repeat(64));
  await db.prepare('UPDATE line_signup_drafts SET consumed_at=? WHERE id=?').bind(Date.now(), draft.draftId).run();
  assert.equal(await good('verified', draft), null, 'consumed draft rejected');
  await db.prepare('UPDATE line_signup_drafts SET consumed_at=0,expires_at=0 WHERE id=?').bind(draft.draftId).run();
  assert.equal(await good('verified', draft), null, 'expired draft rejected');
  const replacement = await good('start', { ...input, email: ' NEW@example.com ' });
  assert.notEqual(replacement.draftId, draft.draftId); assert.equal(await good('verified', draft), null, 'replacement invalidates old browser draft');
  const backup = JSON.parse((await good('backup')).body); assert.ok(!Object.keys(backup.data).some(name => name.startsWith('line_')), 'LINE drafts absent from backup');

  let apiIp = 0;
  const post = (body, { origin = base, cookie = '', ip = `api-${apiIp++}`, contentType = 'application/json', ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } = {}) => worker.fetch(base + '/api/auth/line/registration', { method: 'POST', headers: { origin, cookie, 'cf-connecting-ip': ip, 'content-type': contentType, 'user-agent': ua }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  assert.equal((await post({ action: 'start', ...input }, { origin: 'https://other.example' })).status, 403);
  assert.equal((await post({ action: 'start', ...input }, { origin: '' })).status, 403);
  assert.equal((await post('[]')).status, 400); assert.equal((await post('{')).status, 400); assert.equal((await post({ action: 'other' })).status, 400);
  assert.equal((await post({ action: 'verify', draftId: replacement.draftId, code: '000000' })).status, 400, 'verify action is closed');
  assert.equal((await post({ action: 'start', ...input }, { contentType: 'text/plain' })).status, 400);
  assert.equal((await post(' '.repeat(4097))).status, 400, 'streamed body bounded even without content-length');
  const apiResponse = await post({ action: 'start', ...input, email: 'api@example.com' }); assert.equal(apiResponse.status, 200, await apiResponse.clone().text());
  assert.equal(apiResponse.headers.get('cache-control'), 'no-store'); assert.equal(apiResponse.headers.get('referrer-policy'), 'no-referrer');
  const apiBody = await apiResponse.json(), cookieHeader = apiResponse.headers.get('set-cookie');
  assert.match(cookieHeader, /line_signup_browser=/); assert.match(cookieHeader, /HttpOnly/); assert.match(cookieHeader, /Secure/); assert.match(cookieHeader, /SameSite=lax/i); assert.match(cookieHeader, /Max-Age=1200/);
  assert.deepEqual(Object.keys(apiBody).sort(), ['draftId', 'next']);
  assert.equal(apiBody.next, `/api/auth/line/start?signup=1&draft=${apiBody.draftId}`, 'desktop falls back to existing OAuth start');
  const cookie = cookieHeader.split(';')[0];
  assert.match(cookie, /line_signup_browser=/);
  const mobile = await post({ action: 'start', ...input, email: 'mobile@example.com' }, { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  assert.equal(mobile.status, 200, await mobile.clone().text());
  const mobileBody = await mobile.json();
  assert.match(mobileBody.next, /^https:\/\/liff\.line\.me\/2012557414-abcd1234\?t=[a-f0-9]{64}$/);
  const ticket = new URL(mobileBody.next).searchParams.get('t');
  assert.equal((await good('consume', { ticket })).draftId, mobileBody.draftId, 'LIFF ticket identifies the draft without the original cookie');
  assert.equal((await call('consume', { ticket })).body.draftId, null, 'replayed ticket rejected');
  for (let i = 0; i < 8; i++) assert.equal((await post({ action: 'start', ...input, name: '' }, { ip: 'limit-ip' })).status, 400);
  assert.equal((await post({ action: 'start', ...input }, { ip: 'limit-ip' })).status, 429, 'request rate limit is atomic');
  const off = new Miniflare({ ...options, bindings: { ...bindings, LINE_SIGNUP_ENABLED: 'false' } });
  try { const offWorker = await off.getWorker(), offBase = (await off.ready).origin; const r = await offWorker.fetch(offBase + '/api/auth/line/registration', { method: 'POST', headers: { origin: offBase }, body: '{}' }); assert.equal(r.status, 503); } finally { await off.dispose(); }
  const noLiff = new Miniflare({ ...options, d1Databases: { DB: 'signup-noliff' }, bindings: { ...bindings, LINE_LIFF_ID: '' } });
  try {
    const plain = await noLiff.getWorker(), plainBase = (await noLiff.ready).origin;
    const r = await plain.fetch(plainBase + '/api/auth/line/registration', { method: 'POST', headers: { origin: plainBase, 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'cf-connecting-ip': 'noliff' }, body: JSON.stringify({ action: 'start', ...input, email: 'noliff@example.com' }) });
    assert.equal(r.status, 200, await r.clone().text());
    assert.match((await r.json()).next, /^\/api\/auth\/line\/start\?signup=1&draft=/);
  } finally { await noLiff.dispose(); }
  assert.equal(mails.length, 0, 'LINE signup never calls Resend or LINE APIs');
  console.log('PASS: LINE signup without email OTP, consent, no existing-account takeover, hashed single-use LIFF tickets, liff.state, desktop/mobile fallback, Origin/body/cookie/rate limits and OFF gate.');
} finally { await mf.dispose(); }

if (process.argv.includes('--ui')) await verifyUI();
rmSync(dir, { recursive: true, force: true });

async function verifyUI() {
  const output = join(dir, 'client.js');
  await build({ stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import RegisterForm from './app/register/RegisterForm'; createRoot(document.getElementById('root')).render(<RegisterForm invite="" />);`, resolveDir: resolve('.'), loader: 'tsx' }, outfile: output, bundle: true, format: 'esm', platform: 'browser', tsconfig: resolve('tsconfig.json'), define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'dataurl', '.css': 'css' } });
  const server = createServer((req, res) => {
    if (req.url === '/client.js') { res.setHeader('content-type', 'text/javascript'); res.end(readFileSync(output)); }
    else if (req.url === '/client.css') { res.setHeader('content-type', 'text/css'); res.end(readFileSync(join(dir, 'client.css'))); }
    else { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LINE signup isolated test</title><link rel="stylesheet" href="/client.css"><div id="root"></div><script type="module" src="/client.js"></script></html>'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const launch=()=>chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process'] });
  let browser;
  const shots = resolve('artifacts/line-signup'); mkdirSync(shots, { recursive: true });
  try {
    for (const width of [360, 390, 430]) {
      browser=await launch();
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      let requests = [], delayed = false, release;
      await page.route('**/api/auth/line/config', route => route.fulfill({ json: { login: true, signup: true, liff: true } }));
      await page.route('**/api/auth/line/registration', async route => {
        const body = route.request().postDataJSON(); requests.push(body);
        if (delayed) await new Promise(resolve => { release = resolve; });
        await route.fulfill({ json: { draftId: '12345678-abcd-1234-abcd-123456789abc', next: '/api/auth/line/start?signup=1&draft=12345678-abcd-1234-abcd-123456789abc' } });
      });
      await page.route('**/api/auth/line/start**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>LINE start</p>' }));
      await page.goto(base); await page.getByRole('heading', { name: '新規会員登録' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Googleで登録', exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole('button', { name: 'LINEで登録', exact: true }).isDisabled(), true);
      await page.getByRole('checkbox').first().check();
      assert.equal(await page.getByRole('button', { name: 'Googleで登録', exact: true }).isEnabled(), true, 'Google needs no extra name/email');
      const googleButton = page.getByRole('button', { name: 'Googleで登録', exact: true });
      assert.equal(await googleButton.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(18, 107, 195)', 'Google stays TASUKI blue');
      assert.match(await page.locator('body').innerText(),/掲載停止を希望する場合は当社へ申し出ることができます/);
      await page.screenshot({path:join(shots,`signup-choose-${width}.png`),fullPage:true});
      await page.getByRole('button', { name: 'LINEで登録', exact: true }).click();
      await page.getByRole('heading', { name: 'LINEで登録' }).waitFor();
      assert.equal(await page.getByText('確認コード').count(), 0, 'OTP step is gone');
      assert.equal(await page.getByLabel(/おすすめ案件のお知らせ/).isChecked(), false);
      await page.locator('#line-register-name').fill('入力した本人'); await page.locator('#line-register-email').fill('person@example.com');
      await page.getByRole('checkbox').nth(1).check();
      const lineButton = page.getByRole('button', { name: 'LINEへ進む' });
      assert.equal(await lineButton.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(18, 107, 195)', 'continue stays TASUKI blue');
      assert.ok(await lineButton.evaluate(el => el.getBoundingClientRect().height >= 44));
      await page.screenshot({ path: join(shots, `signup-${width}.png`), fullPage: true });
      delayed = true;
      await lineButton.click(); await page.getByRole('button', { name: 'LINEへ進んでいます…' }).waitFor();
      assert.equal(requests.length, 1); assert.equal(requests[0].action, 'start'); assert.equal(requests[0].featureMaterialConsentVersion,'2027-01-02-v1'); assert.equal(await page.getByRole('button', { name: 'LINEへ進んでいます…' }).isDisabled(), true);
      await page.getByRole('button', { name: '‹ 戻る' }).click();
      release(); delayed = false;
      await page.getByRole('button', { name: 'LINEで登録', exact: true }).click();
      await page.locator('#line-register-name').fill('入力した本人'); await page.locator('#line-register-email').fill('person@example.com');
      await page.getByRole('checkbox').nth(1).check();
      await Promise.all([page.waitForURL('**/api/auth/line/start**'), page.getByRole('button', { name: 'LINEへ進む' }).click()]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: no horizontal overflow`);
      await context.close();await browser.close();
    }
    browser=await launch();
    const context = await browser.newContext(); const page = await context.newPage();
    await page.route('**/api/auth/line/config', route => route.fulfill({ json: { login: false, signup: false } }));
    await page.goto(base); await page.getByRole('button', { name: 'Googleで登録' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'LINEで登録' }).count(), 0, 'OFF gate keeps Google signup only');
    await context.close();
    console.log('PASS: Actual RegisterForm at 360/390/430px: blue 44px+ action, no OTP step, optional notice OFF, pending/cancel, no overflow, unchanged Google payload, and hidden LINE when OFF. Screenshots: artifacts/line-signup/.');
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
}
