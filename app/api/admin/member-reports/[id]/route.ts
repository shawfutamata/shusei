import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { adminHideReportedRequest, adminSetMemberReportDone, adminSuspendReportedMember } from '@/db/moderation';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  const body = await request.json() as { done?: boolean; hideRequestId?: string; suspendMemberId?: string };
  try {
    if (typeof body.hideRequestId === 'string' && body.hideRequestId) await adminHideReportedRequest(body.hideRequestId);
    if (typeof body.suspendMemberId === 'string' && body.suspendMemberId) await adminSuspendReportedMember(body.suspendMemberId);
    if (typeof body.done === 'boolean') await adminSetMemberReportDone(id, body.done);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '更新できませんでした。' }, { status: 400 });
  }
}
