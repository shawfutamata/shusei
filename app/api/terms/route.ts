import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { agreeToTerms, memberHasAgreedToTerms } from '@/db/moderation';

export async function GET() {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  return NextResponse.json({ agreed: await memberHasAgreedToTerms(gate.user.userId) });
}

export async function POST(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({})) as { agree?: unknown };
  if (body.agree !== true) return NextResponse.json({ error: '利用規約と禁止事項への同意が必要です。' }, { status: 400 });
  return NextResponse.json(await agreeToTerms(gate.user));
}
