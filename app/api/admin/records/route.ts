import { NextResponse } from 'next/server';
import { getAdmin } from '@/app/admin-auth';
import { listRecordCatalog, RecordError } from '@/db/admin-records';

// 台帳の目次。運営以外は、管理画面があること自体を返さない。
export async function GET() {
  if (!await getAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  try {
    return NextResponse.json({ kinds: await listRecordCatalog() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof RecordError || error instanceof Error ? error.message : '読み込めませんでした。' }, { status: 400 });
  }
}
