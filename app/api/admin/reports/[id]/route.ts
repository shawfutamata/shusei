import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminSetRequestReportDone } from '@/db/admin';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  const { done } = await request.json() as { done?: boolean };
  try { await withAdminRecordAudit({ actorId: admin.userId, operation: 'update', kind: 'request-reports', recordId: id }, () => adminSetRequestReportDone(id, done === true)); } catch (error) {
    if (error instanceof AdminAuditUnavailable) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
  return NextResponse.json({ ok: true });
}
