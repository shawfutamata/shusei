import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { blockMember, listBlockedMembers, unblockMember } from '@/db/moderation';

export async function GET() {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  return NextResponse.json({ members: await listBlockedMembers(gate.user) });
}

export async function POST(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  try {
    const body = await request.json() as { memberId?: unknown };
    await blockMember(gate.user, typeof body.memberId === 'string' ? body.memberId : '');
    return NextResponse.json({ ok: true, members: await listBlockedMembers(gate.user) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'ブロックできませんでした。' }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  try {
    const body = await request.json() as { memberId?: unknown };
    await unblockMember(gate.user, typeof body.memberId === 'string' ? body.memberId : '');
    return NextResponse.json({ ok: true, members: await listBlockedMembers(gate.user) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'ブロックを解除できませんでした。' }, { status: 400 });
  }
}
