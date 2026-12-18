import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import { adminDeleteAd, adminSetAdStopped } from '@/db/admin';

// 広告の掲載を止める／戻す。枠と数字は消さない（お金をいただいているため）。
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  const { stopped } = await request.json() as { stopped?: boolean };
  try { await withAdminRecordAudit({ actorId: admin.userId, operation: 'update', kind: 'ad-slots', recordId: id }, () => adminSetAdStopped(id, stopped === true)); } catch (error) {
    if (error instanceof AdminAuditUnavailable) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
  return NextResponse.json({ ok: true });
}

// 広告の枠を記録ごと消す。止めたあとのものだけ（adminDeleteAd 側で確かめる）。
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  try {
    const result = await withAdminRecordAudit({ actorId: admin.userId, operation: 'delete', kind: 'ad-slots', recordId: id }, () => adminDeleteAd(id));
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '削除できませんでした。' }, { status: error instanceof AdminAuditUnavailable ? 503 : 400 });
  }
}
