import { NextResponse } from 'next/server';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { deleteRecord, invalidateRecord, readRecord, RecordError, updateRecord } from '@/db/admin-records';

function failed(error: unknown) {
  const message = error instanceof RecordError || error instanceof Error ? error.message : 'できませんでした。';
  const status = error instanceof AdminAuditUnavailable ? 503 : message === '見つかりませんでした。' || message === 'その記録はありません。' ? 404 : 400;
  return NextResponse.json({ error: message }, { status });
}

export async function GET(_request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  if (!await getReadOnlyAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  try {
    return NextResponse.json(await readRecord(kind, decodeURIComponent(id)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return failed(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => null) as { fields?: unknown } | null;
  try {
    const recordId = decodeURIComponent(id);
    return NextResponse.json(await withAdminRecordAudit({ actorId: admin.userId, operation: 'update', kind, recordId },
      () => updateRecord(kind, recordId, body?.fields, admin)));
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => ({})) as { confirm?: boolean };
  try {
    const recordId = decodeURIComponent(id);
    const result = await withAdminRecordAudit({ actorId: admin.userId, operation: 'delete', kind, recordId },
      () => deleteRecord(kind, recordId, body.confirm === true, admin));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => ({})) as { action?: string; confirm?: boolean };
  if (body.action !== 'invalidate') return NextResponse.json({ error: '操作を確認してください。' }, { status: 400 });
  try {
    const recordId = decodeURIComponent(id);
    return NextResponse.json(await withAdminRecordAudit({ actorId: admin.userId, operation: 'invalidate', kind, recordId },
      () => invalidateRecord(kind, recordId, body.confirm === true)));
  } catch (error) {
    return failed(error);
  }
}
