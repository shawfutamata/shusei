import { isRetryableMediaKey } from './admin-media-key-policy';

type RetryStatus = 'queued' | 'working' | 'recovered' | 'blocked_referenced' | 'manual_required' | 'exhausted';
type Reason = '' | 'retry_backend' | 'completed' | 'already_missing' | 'legacy_or_unknown' | 'currently_referenced' | 'attempt_limit' | 'lease_expired_unconfirmed';
type Claim = { objectKey: string; attempts: number };

const FIRST_DELAY = 5 * 60_000;
const LEASE = 2 * 60_000;
const MAX_BATCH = 8;
export const MEDIA_RETRY_LIMIT = 4;
const DELAYS = [5 * 60_000, 15 * 60_000, 60 * 60_000];


async function schemaReady(db: D1Database) {
  const columns = await db.prepare('PRAGMA table_info(admin_media_cleanup)').all<{ name: string }>();
  const names = new Set(columns.results.map((row) => row.name));
  return ['retry_status', 'retry_attempts', 'retry_after_ms', 'retry_lease_id', 'retry_lease_until_ms',
    'retry_ref', 'retry_reason', 'retry_finished_at', 'retry_intent_id'].every((name) => names.has(name));
}

async function claim(db: D1Database, now: number, leaseId: string) {
  // 中断が続いて最終試行の応答がなかったものも、延々と処理中にしない。
  await db.prepare(`UPDATE admin_media_cleanup SET retry_status = 'exhausted',
      retry_reason = 'lease_expired_unconfirmed', retry_finished_at = ?1, retry_lease_id = '', retry_lease_until_ms = 0
    WHERE object_key IN (SELECT object_key FROM admin_media_cleanup
      WHERE retry_status = 'working' AND retry_lease_until_ms <= ?2 AND retry_attempts >= ?3
      ORDER BY retry_lease_until_ms LIMIT ?4)`)
    .bind(new Date(now).toISOString(), now, MEDIA_RETRY_LIMIT, MAX_BATCH).run();
  // 予約と試行回数の更新を単一文で行う。別実行の予約を奪わない。
  const result = await db.prepare(`UPDATE admin_media_cleanup SET retry_status = 'working',
      retry_attempts = retry_attempts + 1, retry_lease_id = ?1, retry_lease_until_ms = ?2,
      retry_ref = CASE WHEN retry_ref = '' THEN lower(hex(randomblob(12))) ELSE retry_ref END
    WHERE object_key IN (
      SELECT object_key FROM admin_media_cleanup
      WHERE retry_attempts < ?3 AND (
        (retry_status = 'queued' AND retry_after_ms <= ?4 AND failed_at <= ?5)
        OR (retry_status = 'working' AND retry_lease_until_ms <= ?4)
      )
      ORDER BY retry_after_ms, failed_at, object_key LIMIT ?6
    )
    RETURNING object_key AS objectKey, retry_attempts AS attempts`)
    .bind(leaseId, now + LEASE, MEDIA_RETRY_LIMIT, now, new Date(now - FIRST_DELAY).toISOString(), MAX_BATCH).all<Claim>();
  return result.results;
}

async function referenced(db: D1Database, key: string) {
  // 参照表が不完全、またはJSONが壊れていて確認できなければ失敗扱い。消して先へ進まない。
  const row = await db.prepare(`SELECT (
      EXISTS (SELECT 1 FROM members WHERE avatar_key = ?1)
      OR EXISTS (SELECT 1 FROM business_cards WHERE image_key = ?1)
      OR EXISTS (SELECT 1 FROM direct_messages WHERE image_key = ?1)
      OR EXISTS (SELECT 1 FROM introduction_messages WHERE image_key = ?1)
      OR EXISTS (SELECT 1 FROM ad_introduction_messages WHERE image_key = ?1)
      OR EXISTS (SELECT 1 FROM admin_media_refs AS r, json_tree(r.keys_json) AS j WHERE j.type = 'text' AND j.atom = ?1)
    ) AS active`).bind(key).first<{ active: number }>();
  if (!row) throw new Error('media reference check unavailable');
  return Boolean(row.active);
}

async function leaseValid(db: D1Database, key: string, leaseId: string, now: number) {
  return Boolean(await db.prepare(`SELECT 1 FROM admin_media_cleanup
    WHERE object_key = ?1 AND retry_status = 'working' AND retry_lease_id = ?2 AND retry_lease_until_ms > ?3`)
    .bind(key, leaseId, now).first());
}

async function finish(db: D1Database, key: string, leaseId: string, status: RetryStatus, reason: Reason, now: number, after = 0) {
  await db.prepare(`UPDATE admin_media_cleanup SET retry_status = ?1, retry_reason = ?2,
      retry_after_ms = ?3, retry_finished_at = ?4, retry_lease_id = '', retry_lease_until_ms = 0
    WHERE object_key = ?5 AND retry_status = 'working' AND retry_lease_id = ?6`)
    .bind(status, reason, after, status === 'queued' ? null : new Date(now).toISOString(), key, leaseId).run();
}

export type MediaRetryBindings = { DB: D1Database; AVATARS: Pick<R2Bucket, 'head' | 'delete'>; ADMIN_MEDIA_RETRY_ENABLED?: string };

export async function runAdminMediaRetry(bindings: MediaRetryBindings, clock = Date.now) {
  // 機能フラグは明示の true のみ。無効ならD1の読み取りすらしない。
  if (bindings.ADMIN_MEDIA_RETRY_ENABLED !== 'true') return { enabled: false, claimed: 0 };
  const { DB: db, AVATARS: bucket } = bindings;
  if (!await schemaReady(db)) throw new Error('media retry migration unavailable');
  const leaseId = crypto.randomUUID();
  const rows = await claim(db, clock(), leaseId);
  for (const row of rows) {
    const key = row.objectKey;
    try {
      if (!isRetryableMediaKey(key)) {
        await finish(db, key, leaseId, 'manual_required', 'legacy_or_unknown', clock());
        continue;
      }
      const object = await bucket.head(key);
      if (await referenced(db, key)) {
        await finish(db, key, leaseId, 'blocked_referenced', 'currently_referenced', clock());
        continue;
      }
      if (!await leaseValid(db, key, leaseId, clock())) continue;
      if (!object) {
        await finish(db, key, leaseId, 'recovered', 'already_missing', clock());
        continue;
      }
      // UUIDの世代は書き戻さない。既存スロット差し替えと公開領域はこの対象外。
      await bucket.delete(key);
      await finish(db, key, leaseId, 'recovered', 'completed', clock());
    } catch {
      const terminal = row.attempts >= MEDIA_RETRY_LIMIT;
      const now = clock();
      await finish(db, key, leaseId, terminal ? 'exhausted' : 'queued',
        terminal ? 'attempt_limit' : 'retry_backend', now, terminal ? 0 : now + DELAYS[row.attempts - 1]);
    }
  }
  return { enabled: true, claimed: rows.length };
}

export async function listAdminMediaRetryStatus(db: D1Database) {
  if (!await schemaReady(db)) {
    const table = await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'admin_media_cleanup'").first();
    const prior = table
      ? await db.prepare('SELECT COUNT(*) AS count FROM admin_media_cleanup').first<{ count: number }>() : null;
    return { ready: false, counts: { queued: prior?.count ?? 0 }, rows: [] };
  }
  const [counts, recent] = await db.batch([
    db.prepare('SELECT retry_status AS status, COUNT(*) AS count FROM admin_media_cleanup GROUP BY retry_status'),
    db.prepare(`SELECT retry_ref AS ref, retry_status AS status, retry_attempts AS attempts, retry_reason AS reason,
        failed_at AS failedAt, retry_finished_at AS finishedAt, retry_after_ms AS retryAfter
      FROM admin_media_cleanup WHERE retry_ref <> '' ORDER BY COALESCE(retry_finished_at, failed_at) DESC, retry_ref LIMIT 40`),
  ]);
  return {
    ready: true,
    counts: Object.fromEntries((counts.results as { status: RetryStatus; count: number }[]).map((row) => [row.status, row.count])),
    rows: recent.results as { ref: string; status: RetryStatus; attempts: number; reason: Reason;
      failedAt: string; finishedAt: string | null; retryAfter: number }[],
  };
}
