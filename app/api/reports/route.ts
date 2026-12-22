import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { isRequestReportReason } from '@/app/request-policy';
import { createMemberReport, type MemberReportKind } from '@/db/moderation';

export async function POST(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const body = await request.json() as { targetKind?: unknown; targetId?: unknown; reason?: unknown; details?: unknown };
  if (body.targetKind !== 'member' && body.targetKind !== 'message') {
    return NextResponse.json({ error: '申し立ての対象を確認してください。' }, { status: 400 });
  }
  if (!isRequestReportReason(body.reason)) {
    return NextResponse.json({ error: '異議申し立ての理由を選んでください。' }, { status: 400 });
  }
  try {
    await createMemberReport(gate.user, {
      targetKind: body.targetKind as MemberReportKind,
      targetId: typeof body.targetId === 'string' ? body.targetId : '',
      reason: body.reason,
      details: typeof body.details === 'string' ? body.details : '',
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '異議申し立てを送れませんでした。' }, { status: 400 });
  }
}
