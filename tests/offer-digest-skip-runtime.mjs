// 夜のまとめが、日本時間の当日より前の未送信オファーをメールせず通知済みにすることを確かめる。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-offer-digest-skip-'));
await build({
  entryPoints: [resolve('tests/offer-digest-skip-worker.ts')],
  outfile: join(dir, 'worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:workers'],
  tsconfig: resolve('tsconfig.json'),
  define: { 'import.meta.env.DEV': 'false' },
  banner: { js: 'var __dirname = ""; var __filename = "";' },
});

const mails = [];
const mf = new Miniflare({
  modules: true,
  modulesRoot: dir,
  scriptPath: join(dir, 'worker.js'),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'offer-digest-skip' },
  r2Buckets: ['AVATARS'],
  bindings: { AUTH_CODE_PEPPER: 'test-pepper', RESEND_API_KEY: 'test', AUTH_FROM_EMAIL: 'noreply@example.test' },
  outboundService: async (request) => {
    assert.equal(request.url, 'https://api.resend.com/emails');
    mails.push(await request.json());
    return new Response('{}');
  },
});

try {
  const worker = await mf.getWorker();
  const db = await mf.getD1Database('DB');
  const digest = async () => {
    const response = await worker.fetch('https://test.example/', { method: 'POST', body: JSON.stringify({ action: 'digest' }) });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return body;
  };

  await worker.fetch('https://test.example/', { method: 'POST', body: JSON.stringify({ action: 'digest' }) });
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const startOfToday = new Date(`${today}T00:00:00+09:00`);
  const yesterday = new Date(startOfToday.getTime() - 60 * 60_000).toISOString();
  const todayMorning = new Date(startOfToday.getTime() + 60 * 60_000).toISOString();
  const now = new Date().toISOString();

  await db.prepare("INSERT INTO members(id,email,display_name,membership_status,mail_on_offer,created_at) VALUES(?,?,?,'active',1,?)").bind('author', 'author@example.test', 'Author', now).run();
  await db.prepare("INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,'active',?)").bind('sender', 'sender@example.test', 'Sender', now).run();
  await db.prepare("INSERT INTO requests(id,author_id,title,description,category,budget_label,area,deadline,status,created_at) VALUES('req-1','author','試験','試験','project','','','','open',?)").bind(now).run();

  const insertOffer = (id, createdAt) => db.prepare("INSERT INTO introductions(id,request_id,introducer_id,person_name,person_company,relationship,fit_reason,consent_confirmed,status,created_at,kind,notified) VALUES(?,?,?,?,?,?,?,?,?,?,?,0)")
    .bind(id, 'req-1', 'sender', '相手', '会社', '知人', '理由', 1, 'proposed', createdAt, 'referral').run();

  await insertOffer('old-1', yesterday);
  await insertOffer('old-2', yesterday);
  assert.deepEqual(await digest(), { recipients: 0, sent: 0 });
  assert.equal(mails.length, 0, 'past pending offers must not send digest mail');
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM introductions WHERE notified = 0").first()).n, 0);

  await insertOffer('today-1', todayMorning);
  await insertOffer('today-2', todayMorning);
  await insertOffer('stale-again', yesterday);
  assert.deepEqual(await digest(), { recipients: 1, sent: 1 });
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /あわせて2件/);
  assert.equal((await db.prepare("SELECT notified FROM introductions WHERE id = 'stale-again'").first()).notified, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM introductions WHERE notified = 0").first()).n, 0);

  console.log('PASS offer digest skip: past JST pending rows are marked notified without mail; today rows still digest.');
} finally {
  await mf.dispose();
  rmSync(dir, { recursive: true, force: true });
}
