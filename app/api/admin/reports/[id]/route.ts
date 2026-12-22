import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminSetRequestReportDone } from '@/db/admin';
import { adminHideReportedRequest, adminSuspendReportedMember } from '@/db/moderation';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  const body = await request.json() as { done?: boolean; hideRequestId?: string; suspendMemberId?: string };
  try {
    if (typeof body.hideRequestId === 'string' && body.hideRequestId) await adminHideReportedRequest(body.hideRequestId);
    if (typeof body.suspendMemberId === 'string' && body.suspendMemberId) await adminSuspendReportedMember(body.suspendMemberId);
    if (typeof body.done === 'boolean') {
      await withAdminRecordAudit({ actorId: admin.userId, operation: 'update', kind: 'request-reports', recordId: id }, () => adminSetRequestReportDone(id, body.done === true));
    }
  } catch (error) {
    if (error instanceof AdminAuditUnavailable) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
  return NextResponse.json({ ok: true });
}
