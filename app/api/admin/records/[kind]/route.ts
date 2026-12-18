import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { listRecords } from '@/db/admin-records';

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  if (!await getReadOnlyAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind } = await context.params;
  const url = new URL(request.url);
  try {
    return NextResponse.json(await listRecords(kind, url.searchParams.get('q') ?? '', Number(url.searchParams.get('offset') ?? 0)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : '読み込めませんでした。';
    return NextResponse.json({ error: message }, { status: message === 'その記録はありません。' ? 404 : 400 });
  }
}
