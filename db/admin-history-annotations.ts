import { env } from 'cloudflare:workers';

type Action = 'correct' | 'hide' | 'restore';

export class HistoryError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function historyAnnotationsInstalled() {
  return Boolean(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='admin_history_annotations'").first());
}

export async function annotationStates(kind: string, refs: string[]) {
  const unique = [...new Set(refs)];
  if (!unique.length || !await historyAnnotationsInstalled()) return new Map<string, { hidden: boolean; corrected: boolean }>();
  // Bounded by the ledger list page; select only references and current display state.
  const data = await env.DB.prepare(`SELECT record_ref AS ref,
    MAX(CASE WHEN action='hide' THEN seq ELSE 0 END) > MAX(CASE WHEN action='restore' THEN seq ELSE 0 END) AS hidden,
    MAX(CASE WHEN action='correct' THEN 1 ELSE 0 END) AS corrected
    FROM admin_history_annotations WHERE record_kind=? AND record_ref IN (${unique.map(() => '?').join(',')})
    GROUP BY record_ref`).bind(kind, ...unique).all<{ ref: string; hidden: number; corrected: number }>();
  return new Map(data.results.map((row) => [row.ref, { hidden: Boolean(row.hidden), corrected: Boolean(row.corrected) }]));
}

export async function readHistoryAnnotations(kind: string, ref: string, before: number | null) {
  if (!await historyAnnotationsInstalled()) return { available: false as const, ref, rows: [], hidden: false, nextBefore: null };
  const params = before == null ? [kind, ref] : [kind, ref, before];
  const result = await env.DB.prepare(`SELECT seq AS id, created_at AS createdAt, actor_member_id AS actorId, action, reason, correction
    FROM admin_history_annotations WHERE record_kind=? AND record_ref=?${before == null ? '' : ' AND seq<?'}
    ORDER BY seq DESC LIMIT 31`).bind(...params).all<{ id: number; createdAt: string; actorId: string; action: Action; reason: string; correction: string }>();
  const rows = result.results.slice(0, 30);
  return { available: true as const, ref, rows,
    hidden: (await annotationStates(kind, [ref])).get(ref)?.hidden ?? false,
    nextBefore: result.results.length > 30 ? rows.at(-1)!.id : null };
}

function checkForm(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HistoryError('入力を確認してください。', 400);
  const entries = Object.keys(input);
  if (entries.some((name) => !['action', 'reason', 'correction', 'ref'].includes(name))) throw new HistoryError('入力を確認してください。', 400);
  const value = input as { action?: unknown; reason?: unknown; correction?: unknown; ref?: unknown };
  const { action, ref } = value;
  if (action !== 'correct' && action !== 'hide' && action !== 'restore') throw new HistoryError('操作を確認してください。', 400);
  if (typeof ref !== 'string' || !/^[a-f0-9]{64}$/.test(ref)) throw new HistoryError('記録を開き直してください。', 409);
  const reason = typeof value.reason === 'string' ? value.reason.trim() : '';
  if (reason.length < 3 || reason.length > 400) throw new HistoryError('理由を3〜400文字で入力してください。', 400);
  const correction = typeof value.correction === 'string' ? value.correction.trim() : '';
  if (action === 'correct' && (correction.length < 1 || correction.length > 2000)) throw new HistoryError('訂正内容を1〜2000文字で入力してください。', 400);
  if (action !== 'correct' && correction) throw new HistoryError('表示操作に訂正内容は不要です。', 400);
  return { action, reason, correction, ref };
}

export async function appendHistoryAnnotation(kind: string, currentRef: string, actorId: string, input: unknown) {
  const value = checkForm(input);
  if (value.ref !== currentRef) throw new HistoryError('原本が変わりました。記録を開き直してください。', 409);
  if (!await historyAnnotationsInstalled()) throw new HistoryError('訂正履歴の設定がありません。管理担当に確認してください。', 503);
  // One insert is the change and its audit event. It never updates/deletes a source
  // row. Transition check in the same SQLite statement also rejects lost races.
  const inserted = await env.DB.prepare(`INSERT INTO admin_history_annotations(record_kind, record_ref, created_at, actor_member_id, action, reason, correction)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE ?='correct' OR
      COALESCE((SELECT action FROM admin_history_annotations WHERE record_kind=? AND record_ref=? AND action IN ('hide','restore') ORDER BY seq DESC LIMIT 1),'restore') <> ?`)
    .bind(kind, currentRef, new Date().toISOString(), actorId, value.action, value.reason, value.correction,
      value.action, kind, currentRef, value.action).run();
  if (!inserted.success) throw new HistoryError('訂正履歴の保存を確認できませんでした。履歴を確認してください。', 503);
  if (inserted.meta.changes !== 1) throw new HistoryError('表示状態がすでに変わっています。履歴を確認してください。', 409);
}
