import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminClearAdGifts } from '@/db/admin';

// その会員が持っている広告の無料券を、まとめて取り消す。
// 行は消さず days_left を 0 にするだけ（何が当たったかの記録は残す）。
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  try {
    const cleared = await withAdminRecordAudit({ actorId: admin.userId, operation: 'invalidate', kind: 'ad-gifts', recordId: id },
      () => adminClearAdGifts(id));
    return NextResponse.json({ ok: true, cleared });
  } catch (error) {
    if (error instanceof AdminAuditUnavailable) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
}
