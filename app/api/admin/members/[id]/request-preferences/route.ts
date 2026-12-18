import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { changeAdminPreferences, PreferenceError, readPreferences } from '@/db/member-request-preferences';

type Context = { params: Promise<{ id: string }> };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(_request: Request, { params }: Context) {
  if (!await getReadOnlyAdmin()) return json({ error: '権限がありません。' }, 404);
  try {
    return json(await readPreferences((await params).id));
  } catch {
    return json({ error: '同期の記録を読み込めませんでした。' }, 503);
  }
}

async function mutate(request: Request, { params }: Context, remove: boolean) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return json({ error: '権限がありません。' }, 404);
  if (request.headers.get('sec-fetch-site') === 'cross-site' || !request.headers.get('content-type')?.startsWith('application/json')) {
    return json({ error: '形式が正しくありません。' }, 415);
  }
  const id = (await params).id;
  try {
    const input = await request.json() as Record<string, unknown> | null;
    if (!input || !Number.isSafeInteger(input.revision) || typeof input.requestId !== 'string' || input.requestId.length > 100
      || (input.list !== 'viewedIds' && input.list !== 'favoriteIds') || (remove && input.confirm !== true)) {
      return json({ error: '変更する記録と確認が必要です。' }, 400);
    }
    return json(await withAdminRecordAudit({
      actorId: admin.userId, operation: remove ? 'delete' : 'update', kind: 'member-request-preferences',
      recordId: JSON.stringify([id, input.list, input.requestId]),
    }, () => changeAdminPreferences(id, input, remove)));
  } catch (error) {
    if (error instanceof PreferenceError) return json({ error: error.message }, error.status);
    if (error instanceof AdminAuditUnavailable) return json({ error: error.message }, 503);
    if (error instanceof SyntaxError) return json({ error: '形式が正しくありません。' }, 400);
    return json({ error: '同期の記録を変更できませんでした。' }, 503);
  }
}

export async function PATCH(request: Request, context: Context) { return mutate(request, context, false); }
export async function DELETE(request: Request, context: Context) { return mutate(request, context, true); }
