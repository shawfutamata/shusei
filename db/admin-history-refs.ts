// Versioned stable source identities. Do not reference credentials or mutable rowids.
const identifiers: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'mail-campaigns': ['id', 'status', 'updated_at'],
  'mail-recipients': ['id', 'status', 'sent_at'],
  'line-notifications': ['event_key', 'status', 'created_at'],
  'line-webhook-events': ['event_id', 'received_at'],
  'line-one-notice': ['test_id', 'status', 'closed'],
  'line-test-budget': ['test_id', 'closed', 'slot1', 'slot2'],
  'owner-mail-test': ['id', 'state'],
  'gacha-days': ['member_id', 'day', 'drawn_at'],
  'gacha-draws': ['member_id', 'campaign_key', 'drawn_at'],
  'member-days': ['member_id', 'day'],
  'member-product-events': ['member_id', 'event_name', 'context', 'occurred_at', 'last_occurred_at'],
  'thread-reads': ['member_id', 'thread_key', 'last_read_at'],
  'thread-hides': ['member_id', 'thread_key', 'hidden_at'],
  'ad-daily': ['ad_id', 'date'],
  'meeting-preanalysis-jobs': ['id', 'revision', 'status'],
  'meeting-preanalysis-events': ['event_id', 'revision', 'changed_at'],
  'meeting-analysis-jobs': ['id', 'status', 'attempts'],
  'meeting-analysis-cache': ['job_id', 'call_key'],
  'meeting-analysis-archives': ['event_id', 'started_at', 'answer_id'],
});

export function supportsAdminHistory(kind: string) {
  return Object.hasOwn(identifiers, kind);
}

export function adminHistorySourceValues(kind: string, row: Record<string, unknown>) {
  if (!supportsAdminHistory(kind)) return null;
  const status = String(row.status);
  if (kind === 'mail-campaigns' && !['sent', 'failed', 'canceled'].includes(status)) return null;
  if (kind === 'mail-recipients' && !['sent', 'failed', 'skipped'].includes(status)) return null;
  if (kind === 'line-notifications' && !['accepted', 'failed', 'expired', 'canceled'].includes(status)) return null;
  if (kind === 'line-one-notice' && Number(row.closed) !== 1) return null;
  if (kind === 'line-test-budget' && Number(row.closed) !== 1 && String(row.slot1) === 'unused' && String(row.slot2) === 'unused') return null;
  if (kind === 'owner-mail-test' && !['accepted', 'rejected', 'unknown'].includes(String(row.state))) return null;
  // Today's figures are still being aggregated; use the existing ad_daily business boundary (UTC).
  if (kind === 'ad-daily' && (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.date)) || String(row.date) >= new Date().toISOString().slice(0, 10))) return null;
  if (['meeting-analysis-jobs', 'meeting-preanalysis-jobs'].includes(kind) && !['complete', 'failed'].includes(status)) return null;
  const values = identifiers[kind].map((name) => row[name]);
  return values.every((value) => typeof value === 'number' || typeof value === 'string') ? values.map(String) : null;
}

export async function adminHistoryRef(kind: string, row: Record<string, unknown>) {
  const values = adminHistorySourceValues(kind, row);
  if (!values) return null;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([1, kind, values])));
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
