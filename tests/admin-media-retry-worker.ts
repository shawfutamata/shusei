import { env } from 'cloudflare:workers';
import { mediaCleanupIntent, removeMediaObjects, ADMIN_MEDIA_CLEANUP_SCHEMA, ADMIN_MEDIA_SCHEMA } from '../db/admin-media-storage';
import { listAdminMediaRetryStatus, MEDIA_RETRY_LIMIT, runAdminMediaRetry } from '../db/admin-media-retry';
import scheduledWorker from '../workers/admin-media-retry';
import { GET as statusGet } from '../app/api/admin/records/media-cleanup/route';
import { setTestAccess } from './fixtures/meeting-platform-auth';
// @ts-expect-error bundled as fixture text by the test runner
import migration from '../db/migrations/0015_admin_media_retry.sql';

const fixture = { async fetch() {
  const checks: string[] = [];
  const ok = (v: unknown, name: string) => { if (!v) throw new Error(name); checks.push(name); };
  const db = env.DB;
  let now = Date.parse('2026-12-18T08:00:00.000Z');
  let forcedTarget = '';
  let failTimes = 0;
  const deletions: string[] = [];
  const bucket = {
    head: (key: string) => env.AVATARS.head(key),
    delete: async (keys: string | string[]) => {
      for (const key of typeof keys === 'string' ? [keys] : keys) {
        deletions.push(key);
        if (key === forcedTarget && failTimes > 0) { failTimes--; throw Error('synthetic transient R2 error'); }
        await env.AVATARS.delete(key);
      }
    },
  };
  const enabled = { DB: db, AVATARS: bucket, ADMIN_MEDIA_RETRY_ENABLED: 'true' };
  const run = () => runAdminMediaRetry(enabled, () => now);
  const objectKey = (i: number, type = 'member-photos') =>
    `${type}/synthetic-identifier/admin-00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const retryRow = (key: string) => db.prepare('SELECT retry_status AS status, retry_attempts AS attempts, retry_reason AS reason FROM admin_media_cleanup WHERE object_key = ?')
    .bind(key).first<{ status: string; attempts: number; reason: string }>();
  const enqueue = (key: string, delay = 3600_000) => db.prepare('INSERT INTO admin_media_cleanup (object_key,failed_at) VALUES (?,?)')
    .bind(key, new Date(now - delay).toISOString()).run();
  const put = (key: string) => env.AVATARS.put(key, 'synthetic fixture file');
  const exists = async (key: string) => Boolean(await env.AVATARS.head(key));

  ok(!(await runAdminMediaRetry({ DB: db, AVATARS: bucket }, () => now)).enabled, 'default-off without even touching absent schema');
  ok((await listAdminMediaRetryStatus(db)).ready === false, 'status may open without applying schema');
  let preMigrationFailed = false;
  try { await run(); } catch { preMigrationFailed = true; }
  ok(preMigrationFailed, 'enabled worker fails closed before explicit migration');
  const schema = (migration as string).split('\n').filter(line => !line.trimStart().startsWith('--')).join('\n').split(';').map(s => s.trim()).filter(Boolean);
  await db.batch([db.prepare(ADMIN_MEDIA_SCHEMA), db.prepare(ADMIN_MEDIA_CLEANUP_SCHEMA), ...[
    'CREATE TABLE members (id TEXT PRIMARY KEY, avatar_key TEXT)',
    ...['business_cards', 'direct_messages', 'introduction_messages', 'ad_introduction_messages'].map(t => `CREATE TABLE ${t} (id TEXT PRIMARY KEY, image_key TEXT)`),
    ...schema,
  ].map(sql => db.prepare(sql))]);

  const orphan = objectKey(1), legacy = 'member-photos/synthetic-identifier', active = objectKey(2), activeRef = objectKey(3, 'request-thumbs'),
    recent = objectKey(4), missing = objectKey(5), notQueued = objectKey(6);
  for (const key of [orphan, legacy, active, activeRef, recent, notQueued]) await put(key);
  for (const key of [orphan, legacy, active, activeRef, missing]) await enqueue(key);
  await enqueue(recent, 10);
  await db.prepare('INSERT INTO members VALUES (?,?)').bind('synthetic-member', active).run();
  await db.prepare("INSERT INTO admin_media_refs VALUES ('synthetic-request','request-photos',1,?)")
    .bind(JSON.stringify([{full: objectKey(7, 'request-images'), thumb: activeRef}])).run();

  await scheduledWorker.scheduled({ scheduledTime: now, cron: '', noRetry() {} }, { DB: db, AVATARS: bucket });
  ok(deletions.length === 0, 'scheduled entrypoint default-off');
  const overlap = await Promise.all([run(), run()]);
  ok(overlap[0].claimed + overlap[1].claimed === 5, 'concurrent runners claim each due row once');
  ok(!await exists(orphan) && (await retryRow(orphan))?.status === 'recovered', 'failed unlink cleanup is recovered');
  ok(await exists(notQueued) && !deletions.includes(notQueued), 'never sweep an object without a cleanup record');
  ok(await exists(legacy) && (await retryRow(legacy))?.status === 'manual_required', 'reusable keys remain for manual review');
  ok(await exists(active) && (await retryRow(active))?.status === 'blocked_referenced', 'current avatar retained');
  ok(await exists(activeRef) && (await retryRow(activeRef))?.status === 'blocked_referenced', 'current nested thumbnail ref retained');
  ok((await retryRow(recent))?.attempts === 0 && await exists(recent), 'immediate queue entries have a grace period');
  ok((await retryRow(missing))?.reason === 'already_missing', 'already absent finalizes without an R2 delete');

  // DBコミット後、R2呼出し前に止まった状態の再現。
  const crashed = objectKey(8);
  await put(crashed);
  await db.prepare('INSERT INTO members VALUES (?,?)').bind('fixture-crash-row', crashed).run();
  const intent = await mediaCleanupIntent([crashed], {
    sql: 'SELECT 1 FROM members WHERE id = ? AND avatar_key = ?', args: ['fixture-crash-row', crashed],
  });
  if (!intent) throw new Error('missing intent');
  await db.batch([intent.statement, db.prepare("UPDATE members SET avatar_key = '' WHERE id = 'fixture-crash-row'")]);
  ok(Boolean(await retryRow(crashed)) && await exists(crashed), 'atomic cleanup intent survives interruption before R2 call');
  await db.prepare('UPDATE admin_media_cleanup SET failed_at = ? WHERE object_key = ?')
    .bind(new Date(now - 600_000).toISOString(), crashed).run();
  await run();
  ok(!await exists(crashed) && (await retryRow(crashed))?.status === 'recovered', 'worker completes interrupted cleanup');

  const successful = objectKey(9);
  await put(successful);
  const done = await mediaCleanupIntent([successful], { sql: 'SELECT 1', args: [] });
  if (!done) throw new Error('missing success intent');
  await done.statement.run();
  await removeMediaObjects([successful], done.id);
  ok(!await exists(successful) && !await retryRow(successful), 'successful immediate delete does not leave a retry row');

  const noisy = objectKey(10);
  forcedTarget = noisy; failTimes = 99;
  await put(noisy); await enqueue(noisy);
  await run();
  ok((await retryRow(noisy))?.attempts === 1 && (await retryRow(noisy))?.status === 'queued', 'transient backend failure is persisted');
  await run();
  ok((await retryRow(noisy))?.attempts === 1, 'backoff prevents hot retry');
  now += 5 * 60_000;
  await run();
  now += 15 * 60_000;
  await run();
  now += 60 * 60_000;
  await run();
  ok((await retryRow(noisy))?.attempts === MEDIA_RETRY_LIMIT && (await retryRow(noisy))?.status === 'exhausted', 'max attempts reaches terminal ops status');
  now += 48 * 60 * 60_000;
  await run();
  ok(await exists(noisy) && deletions.filter(key => key === noisy).length === MEDIA_RETRY_LIMIT, 'terminal job is never automatically replayed');

  const lost = objectKey(11);
  await put(lost);
  await enqueue(lost);
  await db.prepare("UPDATE admin_media_cleanup SET retry_status='working',retry_attempts=?,retry_lease_until_ms=?,retry_lease_id='old-fixture' WHERE object_key=?")
    .bind(MEDIA_RETRY_LIMIT, now + 60_000, lost).run();
  await run();
  ok((await retryRow(lost))?.status === 'working', 'an active lease stays with its owner');
  now += 60_001;
  await run();
  ok((await retryRow(lost))?.reason === 'lease_expired_unconfirmed' && await exists(lost), 'expired final lease does not pretend deletion succeeded');

  const scheduled = objectKey(14);
  await put(scheduled);
  await db.prepare('INSERT INTO admin_media_cleanup (object_key,failed_at) VALUES (?,?)')
    .bind(scheduled, new Date(Date.now() - 3600_000).toISOString()).run();
  await scheduledWorker.scheduled({ scheduledTime: Date.now(), cron: 'fixture-only', noRetry() {} }, enabled);
  ok((await retryRow(scheduled))?.status === 'recovered' && !await exists(scheduled), 'enabled dedicated scheduled entrypoint runs isolated queue');

  setTestAccess(null);
  ok((await statusGet()).status === 404, 'anonymous status denied');
  setTestAccess('venue@example.com');
  ok((await statusGet()).status === 404, 'non-platform operator status denied');
  setTestAccess('platform@example.com');
  const result = await statusGet();
  const report = await result.text();
  ok(result.status === 200 && result.headers.get('cache-control') === 'private, no-store'
    && report.includes('blocked_referenced') && report.includes('exhausted')
    && !report.includes('synthetic-identifier') && !report.includes('objectKey')
    && !report.includes('member-photos') && !report.includes('old-fixture'), 'platform status shows outcomes but no raw keys or leases');
  return Response.json({ pass: true, checks });
} };

export default fixture;
