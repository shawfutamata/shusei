import { Miniflare } from 'miniflare';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-store-review-'));
await build({
  entryPoints: [resolve('tests/store-review-safety-worker.ts')],
  outfile: join(dir, 'worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:workers'],
  tsconfig: resolve('tsconfig.json'),
  define: { 'import.meta.env.DEV': 'false' },
  banner: { js: 'var __dirname = ""; var __filename = "";' },
});

const reviewEmail = `review-${randomBytes(6).toString('hex')}@example.test`;
const reviewCode = String(randomBytes(3).readUIntBE(0, 3) % 1_000_000).padStart(6, '0');
const mf = new Miniflare({
  modules: true,
  modulesRoot: dir,
  scriptPath: join(dir, 'worker.js'),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'store-review-test' },
  r2Buckets: ['AVATARS'],
  bindings: { AUTH_CODE_PEPPER: 'test-pepper', REVIEW_AUTH_EMAIL: reviewEmail, REVIEW_AUTH_CODE: reviewCode },
});

try {
  const worker = await mf.getWorker();
  const db = await mf.getD1Database('DB');
  const call = async (body) => {
    const response = await worker.fetch('https://test.example/', { method: 'POST', body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  assert.equal((await call({ action: 'seed' })).status, 200);
  const blocked = await call({ action: 'block' });
  assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
  assert.equal(blocked.body.board.includes('bob-post'), false);
  assert.equal(blocked.body.blocks[0].id, 'bob');
  const unblocked = await call({ action: 'unblock' });
  assert.equal(unblocked.body.board.includes('bob-post'), true);
  assert.equal((await call({ action: 'report-member' })).status, 200);
  const filtered = await call({ action: 'filter' });
  assert.equal(filtered.body.blocked, true);
  const safe = await call({ action: 'delete-safe' });
  assert.equal(safe.body.done, true, JSON.stringify(safe.body));
  assert.equal(await db.prepare("SELECT id FROM members WHERE id = 'carol'").first(), null);
  const shared = await call({ action: 'delete-shared' });
  assert.equal(shared.body.pending, true, JSON.stringify(shared.body));
  assert.equal((await db.prepare("SELECT membership_status AS status FROM members WHERE id = 'alice'").first()).status, 'canceled');
  assert.ok(await db.prepare("SELECT id FROM direct_messages WHERE id = 'dm1'").first());
  assert.equal((await db.prepare("SELECT status FROM account_deletion_requests WHERE member_id = 'alice'").first()).status, 'pending');

  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO members (id, email, display_name, membership_status, created_at) VALUES ('reviewer', ?, '審査', 'active', ?)`).bind(reviewEmail, now).run();
  const login = await call({ action: 'review-login', email: reviewEmail, code: reviewCode });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.equal(login.body.first, true);
  assert.equal(login.body.second, true);
  const stored = await db.prepare('SELECT code_hash AS hash FROM mobile_auth_codes WHERE email = ?').bind(reviewEmail).first();
  assert.equal(stored, null, 'used review code is single-use until requested again');
  console.log('PASS store review safety: block/hide, report, content filter, immediate and pending deletion, reusable review login.');
} finally {
  await mf.dispose();
  rmSync(dir, { recursive: true, force: true });
}
