import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { listMemberDrafts, saveMemberDraft, type DraftKind } from '@/db/drafts';

export async function GET(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const kind = new URL(request.url).searchParams.get('kind');
  const filter = kind === 'request' || kind === 'ad' ? kind as DraftKind : undefined;
  return NextResponse.json({ drafts: await listMemberDrafts(gate.user.userId, filter) });
}

export async function POST(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => null) as { id?: string; kind?: unknown; payload?: unknown } | null;
  if (!body) return NextResponse.json({ error: '下書きの内容を確認してください。' }, { status: 400 });
  try {
    const draft = await saveMemberDraft(gate.user.userId, { id: typeof body.id === 'string' ? body.id : undefined, kind: body.kind, payload: body.payload });
    return NextResponse.json({ draft });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '下書きを保存できませんでした。' }, { status: 400 });
  }
}
