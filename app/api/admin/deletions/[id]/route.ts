import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { adminCompleteDeletionRequest } from '@/db/moderation';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const { id } = await context.params;
  const body = await request.json() as { note?: unknown };
  try {
    await adminCompleteDeletionRequest(id, typeof body.note === 'string' ? body.note : '');
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '更新できませんでした。' }, { status: 400 });
  }
}
