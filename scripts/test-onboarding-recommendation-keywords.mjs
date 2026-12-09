// Run against an isolated local Vinext/Miniflare server; never points at production.
// Uses the local-only dev identity in lieu of sending login codes or using Google/LINE.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const base = new URL(process.env.PREVIEW_BASE_URL ?? 'http://127.0.0.1:32174');
if (base.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(base.hostname)) {
  throw Error('Expected an isolated loopback-only Miniflare server.');
}
const fixturePath = join(process.env.FIXTURE_STATE_ROOT ?? '.wrangler/state', 'v3/d1/miniflare-D1DatabaseObject');
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ['--no-sandbox'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'ja-JP',
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
});
await context.route('**/*', (route) => {
  if (new URL(route.request().url()).origin === base.origin) return route.continue();
  return route.abort();
});
try {
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  const start = new URL('/api/dev/signin', base);
  start.searchParams.set('return_to', '/register/complete');
  // Model the UI-only marker emitted by both verified new-registration callbacks.
  const markerName = 'tasuki_signup_home_install';
  await context.addCookies([{ name: markerName, value: 'local_seedy', url: base.origin }]);
  await page.goto(start.toString());
  await page.getByRole('heading', { name: 'プロフィール設定' }).waitFor();
  const installGuide = page.getByRole('dialog', { name: 'ホーム画面に追加しませんか？' });
  await installGuide.waitFor();
  assert.equal((await context.cookies()).some((cookie) => cookie.name === markerName), false);
  await installGuide.getByRole('button', { name: '今は追加せずに進む' }).click();
  assert.equal(await installGuide.count(), 0);
  const files = readdirSync(fixturePath).filter((name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite');
  assert.equal(files.length, 1, 'only a fresh project-local Miniflare database may be seeded');
  const d1 = new DatabaseSync(join(fixturePath, files[0]));
  try {
    const members = d1.prepare('SELECT id, email, company FROM members').all();
    assert.ok(members.every((m) => ['local_seedy', 'sample-sato', 'sample-tanaka'].includes(m.id)), 'no live records');
    const local = members.find((m) => m.id === 'local_seedy');
    assert.deepEqual([local?.email, local?.company], ['seedy@sites.test', '']);
    d1.prepare('UPDATE members SET notify_industries=?, recommendation_keywords=? WHERE id=?')
      .run(JSON.stringify(['金融・保険']), JSON.stringify({ collaboration: [], customer: ['法人保険'] }), 'local_seedy');
    const now = new Date().toISOString();
    d1.prepare("INSERT INTO members (id,email,display_name,membership_status,activated_at,created_at) VALUES (?,?,?,'active',?,?)")
      .run('synthetic-fixture-author', 'onboarding-fixture@example.test', '架空 会員', now, now);
    const insert = d1.prepare(`INSERT INTO requests (id, author_id, category, title, description, budget_label, area, deadline, status, created_at)
      VALUES (?, 'synthetic-fixture-author','project',?,'仮の案件です','','',?,?,?)`);
    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    insert.run('match-new', '動画制作で協業したい', future, 'open', now);
    insert.run('match-closed', '動画制作で協業したい・終了済み', future, 'closed', now);
    insert.run('no-match', '陶器の共同展示', future, 'open', now);
  } finally { d1.close(); }

  await page.reload();
  await page.getByRole('button', { name: 'キーワードを確認・変更する' }).waitFor();
  assert.equal(await installGuide.count(), 0, 'registered page reload cannot repeat the guide');
  assert.equal(await page.locator('#notify-industries').count(), 0);
  await page.getByRole('group', { name: /自分の業種/ }).waitFor();
  await page.getByRole('button', { name: 'キーワードを確認・変更する' }).click();
  const dialog = page.getByRole('dialog', { name: '何を探していますか？' });
  await dialog.getByRole('button', { name: '協業する企業を探す' }).click();
  const entry = dialog.getByLabel('おすすめに出したいキーワード');
  await entry.fill('１、２、３、４、５、６、７、８、９');
  const writes = [];
  page.on('request', (request) => { if(request.method() === 'PUT') writes.push(request.url()); });
  await dialog.getByRole('button', { name: 'キーワードを保存' }).click();
  await dialog.getByRole('status').getByText('キーワードは1つの目的につき8個まで入力できます。').waitFor();
  assert.equal(writes.length, 0);

  await entry.fill(' 動画制作 、 ＷＥＢ改修\n動画制作 ');
  if (process.env.FIXTURE_SCREENSHOT_PATH) await page.screenshot({ path: process.env.FIXTURE_SCREENSHOT_PATH });
  const save = page.waitForResponse((response) => response.url().endsWith('/api/recommendation-keywords') && response.request().method() === 'PUT');
  await dialog.getByRole('button', { name: 'キーワードを保存' }).click();
  const saveResponse = await save;
  assert.equal(saveResponse.status(), 200);
  const expected = { collaboration: ['動画制作', 'web改修'], customer: ['法人保険'] };
  assert.deepEqual((await saveResponse.json()).keywords, expected);
  await dialog.getByRole('button', { name: '協業する企業を探す（登録済み 2件）' }).waitFor();
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('heading', { name: 'プロフィール設定' }).waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.getByRole('button', { name: 'キーワードを確認・変更する' }).focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'お客様を探す（登録済み 1件）' }).click();
  assert.equal(await entry.inputValue(), '法人保険');
  await dialog.getByRole('button', { name: '目的の選択に戻る' }).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);

  await page.getByPlaceholder('株式会社〇〇／屋号').fill('架空テスト屋号');
  await page.getByRole('button', { name: 'プロフィールを保存する' }).click();
  await page.getByRole('button', { name: 'あとで', exact: true }).click();
  const postProfile = await context.request.get(new URL('/api/recommendation-keywords', base).toString());
  assert.deepEqual((await postProfile.json()).keywords, expected);
  await page.getByRole('tab', { name: 'おすすめ案件' }).click();
  await page.getByRole('heading', { name: '動画制作で協業したい', exact: true }).waitFor();
  assert.equal(await page.getByText('動画制作で協業したい・終了済み').count(), 0);
  assert.equal(await page.getByText('陶器の共同展示').count(), 0);

  const memberLoad = page.waitForResponse((response) => response.url().endsWith('/api/recommendation-keywords') && response.request().method() === 'GET');
  await page.goto(new URL('/?tab=mypage', base).toString());
  await memberLoad; // Wait for the client to hydrate before tapping the SSR-rendered button.
  await page.getByRole('button', { name: /こんな人を探しています/ }).click();
  await dialog.getByRole('button', { name: '協業する企業を探す（登録済み 2件）' }).click();
  assert.equal(await entry.inputValue(), '動画制作、web改修');
  const referral = dialog.locator('details.referral-consultation');
  assert.equal(await referral.getAttribute('open'), null);
  await referral.getByText('見つからないときは、運営に紹介を相談する').click();
  await dialog.getByRole('group', { name: /探している業種/ }).waitFor();
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await page.getByRole('button', { name: '使い方をもう一度見る' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '次へ', exact: true }).click();
  await page.getByRole('button', { name: 'ガイドを完了する' }).click();
  await page.getByRole('group', { name: /おすすめに出したい業種/ }).waitFor();
  assert.equal(await installGuide.count(), 0);

  async function assertNoInstallGuide({ deviceUa, returnTo, marker, installed = false, native = false }) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: deviceUa });
    await c.route('**/*', (route) => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
    try {
      if (marker) await c.addCookies([{ name: markerName, value: marker, url: base.origin }]);
      if (installed) await c.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
      if (native) await c.addInitScript(() => Object.defineProperty(window, 'ReactNativeWebView', { value: {} }));
      const p = await c.newPage();
      const target = new URL('/api/dev/signin', base);
      target.searchParams.set('return_to', returnTo);
      const hydrating = p.waitForResponse((r) => r.url().endsWith('/api/recommendation-keywords'));
      await p.goto(target.toString());
      await hydrating;
      await p.getByRole('button', { name: 'あとで', exact: true }).click();
      assert.equal(await p.getByRole('dialog', { name: 'ホーム画面に追加しませんか？' }).count(), 0);
      assert.equal((await c.cookies()).some((cookie) => cookie.name === markerName), false);
    } finally { await c.close(); }
  }
  const mobile = await page.evaluate(() => navigator.userAgent);
  await assertNoInstallGuide({ deviceUa: mobile, returnTo: '/' });
  await assertNoInstallGuide({ deviceUa: mobile, returnTo: '/?welcome=registered' });
  await assertNoInstallGuide({ deviceUa: mobile, returnTo: '/?welcome=registered', marker: 'different-member' });
  await assertNoInstallGuide({ deviceUa: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36', returnTo: '/?welcome=registered', marker: 'local_seedy' });
  await assertNoInstallGuide({ deviceUa: mobile, returnTo: '/?welcome=registered', marker: 'local_seedy', installed: true });
  await assertNoInstallGuide({ deviceUa: mobile, returnTo: '/?welcome=registered', marker: 'local_seedy', native: true });

  const finalDb = new DatabaseSync(join(fixturePath, files[0]), { readOnly: true });
  try {
    const result = finalDb.prepare('SELECT company, notify_industries, recommendation_keywords FROM members WHERE id = ?').get('local_seedy');
    assert.equal(result.company, '架空テスト屋号');
    assert.deepEqual(JSON.parse(result.notify_industries), ['金融・保険']);
    assert.deepEqual(JSON.parse(result.recommendation_keywords), expected);
  } finally { finalDb.close(); }
  assert.deepEqual(pageErrors, []);
  console.log('PASS: first registration keyword dialog, both purposes, validation, real local API and D1, recommendations, separate profile/referral, and one-shot mobile signup installation guide with all exclusion checks.');
} finally {
  await browser.close();
}
