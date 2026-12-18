import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminDeleteRequest } from '@/db/admin';

// 会員をまたいで、問題のある案件を消す。やり取りと紹介も一緒に消える。
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  try {
    const result = await withAdminRecordAudit({ actorId: admin.userId, operation: 'delete', kind: 'requests', recordId: id }, () => adminDeleteRequest(id));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '削除できませんでした。' }, { status: error instanceof AdminAuditUnavailable ? 503 : 400 });
  }
}
