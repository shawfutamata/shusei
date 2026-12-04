import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { listRecommendedMembers } from '@/db/data';

export async function GET() {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  // ID と設定の両方をサーバーで決定。会員ごとの結果は共有キャッシュに入れない。
  return NextResponse.json(await listRecommendedMembers(gate.user.userId), {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
