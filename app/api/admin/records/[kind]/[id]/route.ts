import { NextResponse } from 'next/server';
import { getAdmin } from '@/app/admin-auth';
import { deleteRecord, invalidateRecord, readRecord, RecordError, updateRecord } from '@/db/admin-records';

function failed(error: unknown) {
  const message = error instanceof RecordError || error instanceof Error ? error.message : 'できませんでした。';
  const status = message === '見つかりませんでした。' || message === 'その記録はありません。' ? 404 : 400;
  return NextResponse.json({ error: message }, { status });
}

export async function GET(_request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  if (!await getAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  try {
    return NextResponse.json(await readRecord(kind, decodeURIComponent(id)));
  } catch (error) {
    return failed(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => null) as { fields?: unknown } | null;
  try {
    return NextResponse.json(await updateRecord(kind, decodeURIComponent(id), body?.fields, { userId: admin.userId, email: admin.email }));
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => ({})) as { confirm?: boolean };
  try {
    await deleteRecord(kind, decodeURIComponent(id), body.confirm === true, { userId: admin.userId, email: admin.email });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  if (!await getAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { kind, id } = await context.params;
  const body = await request.json().catch(() => ({})) as { action?: string; confirm?: boolean };
  if (body.action !== 'invalidate') return NextResponse.json({ error: '操作を確認してください。' }, { status: 400 });
  try {
    return NextResponse.json(await invalidateRecord(kind, decodeURIComponent(id), body.confirm === true));
  } catch (error) {
    return failed(error);
  }
}
