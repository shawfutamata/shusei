import { getReadOnlyAdmin } from './admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';

/** Gate user-triggered runs, not requests already authenticated as a scheduler. */
export async function runAdminManualTask(
  request: Request,
  kind: 'mail-campaigns' | 'line-notifications' | 'offer-digest' | 'backup',
  run: () => Promise<unknown>,
  options: { requireOrigin?: boolean } = {},
) {
  const source = request.headers.get('origin');
  const origin = new URL(request.url).origin;
  if ((source && source !== origin) || (options.requireOrigin && source !== origin)) {
    return new Response('Not found', { status: 404 });
  }
  const admin = await getReadOnlyAdmin();
  if (!admin) return new Response('Not found', { status: 404 });
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    const data = await withAdminRecordAudit({
      actorId: admin.userId, operation: 'manual_run', kind, recordId: 'manual',
    }, run);
    return Response.json(data, { headers });
  } catch (error) {
    if (error instanceof AdminAuditUnavailable) return Response.json({ error: error.message }, { status: 503, headers });
    return Response.json({ error: '手動実行の結果を確認できませんでした。繰り返す前に状態を確認してください。' },
      { status: 500, headers });
  }
}
