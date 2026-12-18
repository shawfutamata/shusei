import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminIntroduceSurveyMember } from '@/db/admin';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({})) as { memberId?: unknown; note?: unknown };
  if (typeof body.memberId !== 'string' || typeof body.note !== 'string') {
    return NextResponse.json({ error: '紹介する会員を選んでください。' }, { status: 400 });
  }
  const { memberId, note } = body;
  try {
    await withAdminRecordAudit({ actorId: admin.userId, operation: 'update', kind: 'matching-surveys', recordId: id }, () => adminIntroduceSurveyMember(id, memberId, note));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '紹介できませんでした。' }, { status: error instanceof AdminAuditUnavailable ? 503 : 400 });
  }
}
