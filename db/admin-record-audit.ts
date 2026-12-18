import { env } from 'cloudflare:workers';
import { recordKind } from './admin-record-catalog';

export type AdminAuditOperation =
  | 'update' | 'delete' | 'invalidate' | 'media_replace' | 'media_delete'
  | 'create' | 'restore' | 'publish' | 'import' | 'schedule' | 'cancel_schedule' | 'manual_run';

type AuditInput = {
  actorId: string;
  operation: AdminAuditOperation;
  kind: string;
  recordId: string;
};
export class AdminAuditUnavailable extends Error {
  constructor() {
    super('操作履歴に記録できないため変更しませんでした。管理者に確認してください。');
  }
}

async function targetRef(recordId: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(recordId));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

export async function withAdminRecordAudit<T>(input: AuditInput, action: () => Promise<T>): Promise<T> {
  const id = crypto.randomUUID();
  // Only the metadata of the operation is recorded: no message, URL, field values or raw target IDs.
  const kind = recordKind(input.kind) || ['offer-digest', 'backup', 'member-request-preferences'].includes(input.kind) ? input.kind : 'unknown';
  try {
    const result = await env.DB.prepare(`INSERT INTO admin_record_audit
      (id, recorded_at, actor_member_id, operation, record_kind, target_ref, outcome)
      VALUES (?, ?, ?, ?, ?, ?, 'started')`).bind(id, new Date().toISOString(), input.actorId,
        input.operation, kind, await targetRef(input.recordId)).run();
    if (!result.success || result.meta.changes !== 1) throw new Error('audit write failed');
  } catch { throw new AdminAuditUnavailable(); }

  async function finish(outcome: 'succeeded' | 'not_confirmed' | 'cleanup_pending') {
    try {
      const result = await env.DB.prepare("UPDATE admin_record_audit SET outcome=?, finished_at=? WHERE id=? AND outcome='started'")
        .bind(outcome, new Date().toISOString(), id).run();
      if (!result.success || result.meta.changes !== 1) throw new Error('audit finish failed');
    } catch {
      // A durable 'started' entry remains. Never imply the business change failed and invite a retry.
      console.error('Admin audit outcome could not be recorded', id);
    }
  }
  let value: T;
  try { value = await action(); }
  catch (error) { await finish('not_confirmed'); throw error; }
  const cleanupPending = value && typeof value === 'object' && 'cleanupPending' in value && Number(value.cleanupPending) > 0;
  await finish(cleanupPending ? 'cleanup_pending' : 'succeeded');
  return value;
}

export async function listAdminRecordAudit() {
  const table = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='admin_record_audit'").first();
  if (!table) return { rows: [], missing: true };
  const data = await env.DB.prepare(`SELECT id, recorded_at AS recordedAt, finished_at AS finishedAt, actor_member_id AS actorId,
      operation, record_kind AS kind, target_ref AS targetRef, outcome
      FROM admin_record_audit ORDER BY recorded_at DESC, id DESC LIMIT 100`).all();
  return { rows: data.results, missing: false };
}
