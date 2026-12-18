import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { listAdminRecordAudit } from '@/db/admin-record-audit';

export async function GET() {
  if (!await getReadOnlyAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  return NextResponse.json(await listAdminRecordAudit(), { headers: { 'Cache-Control': 'private, no-store' } });
}
