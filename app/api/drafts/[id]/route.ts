import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { deleteMemberDraft, getMemberDraft, saveMemberDraft } from '@/db/drafts';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const draft = await getMemberDraft(gate.user.userId, id);
  if (!draft) return NextResponse.json({ error: 'この下書きは見つかりませんでした。' }, { status: 404 });
  return NextResponse.json({ draft });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const body = await request.json().catch(() => null) as { kind?: unknown; payload?: unknown } | null;
  if (!body) return NextResponse.json({ error: '下書きの内容を確認してください。' }, { status: 400 });
  try {
    const draft = await saveMemberDraft(gate.user.userId, { id, kind: body.kind, payload: body.payload });
    return NextResponse.json({ draft });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '下書きを保存できませんでした。' }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  try {
    await deleteMemberDraft(gate.user.userId, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '下書きを削除できませんでした。' }, { status: 400 });
  }
}
