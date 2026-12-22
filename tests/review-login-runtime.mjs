import { Miniflare } from 'miniflare';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-review-login-'));
await build({
  entryPoints: [resolve('tests/review-login-worker.ts')],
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
const otherEmail = `member-${randomBytes(6).toString('hex')}@example.test`;
const reviewCode = String(randomBytes(3).readUIntBE(0, 3) % 1_000_000).padStart(6, '0');
const wrongCode = String((Number(reviewCode) + 1) % 1_000_000).padStart(6, '0');

async function withWorker(bindings, run) {
  let sent = 0;
  const mf = new Miniflare({
    modules: true,
    modulesRoot: dir,
    scriptPath: join(dir, 'worker.js'),
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: `review-login-${randomBytes(4).toString('hex')}` },
    r2Buckets: ['AVATARS'],
    bindings: { AUTH_CODE_PEPPER: 'test-pepper', RESEND_API_KEY: 'test', AUTH_FROM_EMAIL: 'noreply@example.test', ADMIN_EMAILS: reviewEmail, ...bindings },
    outboundService: async (request) => {
      if (new URL(request.url).hostname === 'api.resend.com') {
        sent += 1;
        return new Response('{}');
      }
      return new Response('Denied', { status: 403 });
    },
  });
  try {
    const worker = await mf.getWorker();
    const db = await mf.getD1Database('DB');
    const call = async (body) => {
      const response = await worker.fetch('https://test.example/', { method: 'POST', body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    };
    await run({ call, db, sent: () => sent });
  } finally {
    await mf.dispose();
  }
}

try {
  await withWorker({}, async ({ call, sent }) => {
    assert.equal((await call({ action: 'seed-member', id: 'reviewer', email: reviewEmail })).status, 200);
    const requested = await call({ action: 'request', email: reviewEmail });
    assert.equal(requested.status, 200, JSON.stringify(requested.body));
    assert.equal(sent(), 1, 'unset secrets must keep normal mail login');
    const verified = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(verified.status, 400, 'fixed code must not work while secrets are unset');
  });

  await withWorker({ REVIEW_AUTH_EMAIL: reviewEmail }, async ({ call, sent }) => {
    assert.equal((await call({ action: 'seed-member', id: 'reviewer', email: reviewEmail })).status, 200);
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    assert.equal(sent(), 1, 'missing code secret must leave the feature off');
  });

  await withWorker({ REVIEW_AUTH_CODE: reviewCode }, async ({ call, sent }) => {
    assert.equal((await call({ action: 'seed-member', id: 'reviewer', email: reviewEmail })).status, 200);
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    assert.equal(sent(), 1, 'missing email secret must leave the feature off');
  });

  await withWorker({ REVIEW_AUTH_EMAIL: reviewEmail, REVIEW_AUTH_CODE: reviewCode.slice(0, 5) }, async ({ call, sent }) => {
    assert.equal((await call({ action: 'seed-member', id: 'reviewer', email: reviewEmail })).status, 200);
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    assert.equal(sent(), 1, 'short review codes must leave the feature off');
  });

  await withWorker({}, async ({ call, db }) => {
    const day = new Date().toISOString().slice(0, 10);
    assert.equal((await call({ action: 'seed-numbered', id: 'early', email: 'early@example.test', memberNo: '1', createdAt: `${day}T01:00:00.000Z` })).status, 200);
    assert.equal((await call({ action: 'seed-numbered', id: 'later', email: 'later@example.test', memberNo: '2', createdAt: `${day}T08:00:00.000Z` })).status, 200);
    assert.equal((await call({ action: 'seed-unnumbered', id: 'sqlite-now', email: 'sqlite-now@example.test', createdAt: `${day} 04:00:00` })).status, 200);
    const legacy = await call({ action: 'legacy-rank', id: 'sqlite-now' });
    assert.equal(legacy.body.collides, true, 'mixed created_at formats must be shown to collide under the old rank formula');
    const numbered = await call({ action: 'renumber' });
    assert.equal(numbered.status, 200, JSON.stringify(numbered.body));
    const nos = numbered.body.members.map((row) => row.memberNo);
    assert.equal(new Set(nos).size, nos.length);
    assert.ok(nos.every((value) => value > 0));
    const repaired = await db.prepare("SELECT member_no AS memberNo FROM members WHERE id = 'sqlite-now'").first();
    assert.equal(repaired.memberNo, 3);
    assert.equal((await db.prepare("SELECT member_no AS memberNo FROM members WHERE id = 'early'").first()).memberNo, 1);
    assert.equal((await db.prepare("SELECT member_no AS memberNo FROM members WHERE id = 'later'").first()).memberNo, 2);
  });

  await withWorker({ REVIEW_AUTH_EMAIL: reviewEmail, REVIEW_AUTH_CODE: reviewCode }, async ({ call, db, sent }) => {
    assert.equal((await call({ action: 'seed-member', id: 'other', email: otherEmail })).status, 200);
    const created = await call({ action: 'request', email: reviewEmail });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(sent(), 0, 'review request must not send mail');
    const member = await call({ action: 'member', email: reviewEmail });
    assert.equal(member.body.member.status, 'active');
    assert.equal(member.body.member.inviteCode, '');
    const admin = await call({ action: 'admin', email: reviewEmail });
    assert.equal(admin.body.admin, false, 'review account must never be admin');

    const first = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.admin, false);
    assert.equal(first.body.canUseApp, true);

    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    const second = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(second.status, 200, JSON.stringify(second.body));

    assert.equal((await call({ action: 'request', email: otherEmail })).status, 200);
    assert.equal(sent(), 1, 'other members still receive mail');
    const otherReviewCode = await call({ action: 'verify', email: otherEmail, code: reviewCode });
    assert.equal(otherReviewCode.status, 400, 'fixed code must not sign in a different account');

    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    for (let i = 0; i < 5; i += 1) {
      const failed = await call({ action: 'verify', email: reviewEmail, code: wrongCode });
      assert.equal(failed.status, 400);
    }
    const locked = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(locked.status, 400, 'correct code must fail after too many attempts');
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    const stillLocked = await call({ action: 'attempts', email: reviewEmail });
    assert.equal(stillLocked.body.attempts, 5, 'review re-request must not reset attempts');
    const afterResend = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(afterResend.status, 400, 're-request must not unlock a locked review code');

    assert.equal((await call({ action: 'expire-code', email: reviewEmail })).status, 200);
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    const unlocked = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(unlocked.status, 200, JSON.stringify(unlocked.body));

    const deleted = await call({ action: 'delete', email: reviewEmail });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(deleted.body.done, true);
    assert.equal(await db.prepare('SELECT id FROM members WHERE email = ?').bind(reviewEmail).first(), null);
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    const recreated = await call({ action: 'member', email: reviewEmail });
    assert.match(String(recreated.body.member.createdAt), /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(Number(recreated.body.member.memberNo) > 0);
    const afterDelete = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(afterDelete.status, 200, JSON.stringify(afterDelete.body));
    assert.equal(afterDelete.body.admin, false);
    const posted = await call({ action: 'post-without-avatar', email: reviewEmail });
    assert.equal(posted.status, 200, JSON.stringify(posted.body));
    assert.equal(posted.body.avatarKey, '');
    assert.ok(posted.body.id);

    const pending = await call({ action: 'share-and-delete', email: reviewEmail });
    assert.equal(pending.status, 200, JSON.stringify(pending.body));
    assert.equal(pending.body.pending, true);
    assert.equal((await db.prepare('SELECT membership_status AS status FROM members WHERE email = ?').bind(reviewEmail).first()).status, 'canceled');
    assert.equal((await call({ action: 'request', email: reviewEmail })).status, 200);
    const restored = await call({ action: 'member', email: reviewEmail });
    assert.equal(restored.body.member.status, 'active');
    const afterPending = await call({ action: 'verify', email: reviewEmail, code: reviewCode });
    assert.equal(afterPending.status, 200, JSON.stringify(afterPending.body));
  });

  console.log('PASS review login: secrets required, no mail, exact account only, attempt lock, non-admin, member_no collision, delete then sign-in and post without avatar.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
