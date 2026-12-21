// Expo Web exportの画面・操作だけを小画面で確認する。実機やOAuthの実サービスは使わない。
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';

const base = 'http://127.0.0.1:7494';
const web = resolve(process.argv[2] || 'qa-signup-web');
const shots = process.env.SCREENSHOTS_DIR || '';
if (shots) mkdirSync(shots, { recursive: true });
const server = createServer((req, res) => {
  let path = resolve(web + new URL(req.url, base).pathname);
  if (path !== web && !path.startsWith(web + sep)) return res.writeHead(404).end();
  if (path === web || !existsSync(path) || !statSync(path).isFile()) path = resolve(web, 'index.html');
  const mime = { '.js': 'application/javascript', '.json': 'application/json', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css', '.ttf': 'font/ttf' };
  return res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream' }).end(readFileSync(path));
});
await new Promise(r => server.listen(7494, '127.0.0.1', r));
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  for (const width of [360, 390, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage(), seen = [], failures = [];
    page.on('pageerror', err => failures.push(err.message));
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      const syntheticApi = (url.origin === 'https://tasuki.club' || url.hostname === '127.0.0.1') && url.pathname.startsWith('/api/');
      if (url.origin !== base && !syntheticApi) return route.abort('blockedbyclient');
      const cors = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (process.env.DEBUG_REG_UI) console.error(request.method(), url.origin + url.pathname);
      let data = {}; let status = 200;
      switch (url.pathname) {
        case '/api/auth/line/config': data = { login: true, signup: true }; break;
        case '/api/mobile/auth/register':
          if (request.method() === 'GET') data = { google: true, line: true, email: true };
          else {
            const body = request.postDataJSON(); seen.push(body);
            if (body.action === 'email-request') data = { draftId: '1246d54b-4b0c-4705-92d4-0019fc769420' };
            else if (body.action === 'line-request') data = { draftId: '99e2d54b-4b0c-4705-92d4-0019fc769420', browserToken: '1'.repeat(64) };
            else if (body.action === 'line-verify' && body.code === '123456') data = { start: '2'.repeat(64) + '.' + '3'.repeat(64) };
            else { data = { error: '確認コードが正しくありません。確認して再度入力してください。' }; status = 400; }
          }
          break;
        case '/api/auth/line/start':
          // ポップアップを閉じればアプリ側は認証中断として扱い、メール確認済みの画面へ戻る。
          return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script>setTimeout(()=>window.close(),300)</script>' });
        default:
          if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { error: 'mock only' } });
          return route.continue();
      }
      await route.fulfill({ status, json: data, headers: cors });
    });
    await page.goto(base + '/?invite=INVITECODE');
    const open = page.getByRole('button', { name: '初めての方は、新規登録' });
    await open.waitFor(); await open.click();
    await page.getByRole('heading', { name: '新規会員登録' }).waitFor();
    await page.getByText('紹介リンクから登録しています。').waitFor();
    const google = page.getByRole('button', { name: 'Googleで登録' });
    const line = page.getByRole('button', { name: 'LINEで登録', exact: true });
    try { await google.waitFor({ timeout: 5000 }); } catch (error) {
      console.error((await page.locator('body').innerText()).slice(0, 1200), failures, seen);
      throw error;
    }
    assert.equal(await google.isDisabled(), true);
    await page.getByRole('checkbox', { name: '20歳以上です' }).click();
    assert.equal(await google.isDisabled(), true);
    await page.getByRole('checkbox', { name: '利用規約・プライバシーポリシーに同意する' }).click();
    assert.equal(await google.isEnabled(), true);
    assert.equal(await line.isEnabled(), true);
    if (shots && width === 390) await page.screenshot({ path: resolve(shots, 'registration-390.png'), fullPage: true });
    await line.click();
    await page.getByLabel('お名前', { exact: true }).fill('架空テスト');
    await page.getByLabel('登録するメールアドレス').fill('line@example.invalid');
    const send = page.getByRole('button', { name: '確認コードを送る' });
    assert.equal(await send.isDisabled(), true);
    await page.getByRole('checkbox', { name: /^LINEのユーザーID/ }).click();
    assert.equal(await send.isEnabled(), true);
    assert.equal(await page.getByRole('checkbox', { name: /^メールでメッセージ/ }).getAttribute('aria-checked') !== 'true', true);
    await send.click();
    const code = page.getByLabel('6桁の確認コード', { exact: true });
    await code.waitFor();
    assert.equal(seen[0].invite, 'INVITECODE');
    assert.equal(seen[0].lineConsent, true);
    assert.equal(seen[0].mailConsent, false);
    await code.fill('111111');
    await page.getByRole('button', { name: 'メールを確認してLINEへ進む' }).click();
    await page.getByText('確認コードが正しくありません。確認して再度入力してください。').waitFor();
    if (shots && width === 390) await page.screenshot({ path: resolve(shots, 'registration-line-otp-390.png'), fullPage: true });
    await code.fill('123456');
    await page.getByRole('button', { name: 'メールを確認してLINEへ進む' }).click();
    await page.getByText('メール確認済みです。LINEの本人認証が終わるまで登録は完了しません。').waitFor();
    await page.getByText('登録を中断しました。').waitFor();
    assert.equal(await page.getByRole('button', { name: 'LINEの本人認証を続ける' }).isEnabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, '横方向にはみ出さない');
    await page.getByRole('button', { name: 'ログイン画面に戻る' }).click();
    await page.getByRole('button', { name: 'メールでログイン' }).waitFor();
    await open.click();
    const emailEntry = page.getByRole('button', { name: 'メールで登録', exact: true });
    await emailEntry.waitFor();
    assert.equal(await emailEntry.isDisabled(), true);
    await page.getByRole('checkbox', { name: '20歳以上です' }).click();
    await page.getByRole('checkbox', { name: '利用規約・プライバシーポリシーに同意する' }).click();
    await emailEntry.click();
    await page.getByRole('heading', { name: 'メールで新規登録' }).waitFor();
    if (shots && width === 390) await page.screenshot({ path: resolve(shots, 'registration-email-390.png'), fullPage: true });
    await page.getByLabel('お名前', { exact: true }).fill('メールの架空テスト');
    await page.getByLabel('登録するメールアドレス').fill('onlyemail@example.invalid');
    await page.getByRole('button', { name: '確認コードを送る' }).click();
    const emailCode = page.getByLabel('6桁の確認コード', { exact: true });
    await emailCode.waitFor();
    const sentEmail = seen.find(x => x.action === 'email-request');
    assert.ok(sentEmail && sentEmail.adult && sentEmail.consent && sentEmail.invite === 'INVITECODE' && !('lineConsent' in sentEmail));
    await emailCode.fill('111111');
    await page.getByRole('button', { name: '確認して登録する' }).click();
    await page.getByText('確認コードが正しくありません。確認して再度入力してください。').waitFor();
    assert.ok(seen.find(x => x.action === 'email-verify' && x.code === '111111' && x.email === 'onlyemail@example.invalid'));
    if (shots && width === 390) await page.screenshot({ path: resolve(shots, 'registration-email-otp-390.png'), fullPage: true });
    await page.getByRole('button', { name: 'メール登録を中断・入力し直す' }).click();
    await emailEntry.waitFor();
    assert.deepEqual(failures, []);
    console.log(`PASS ${width}px: 同意2つ、メールとLINEコード入力、エラー、中断、再開、既存ログインへ戻る。`);
    await context.close();
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
