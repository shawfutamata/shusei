import { NextResponse } from 'next/server';
import { consumeMobileOAuthHandoff } from '@/db/data';
import { checkSubmissionLimit } from '@/db/meetings';

export async function POST(request: Request) {
  try {
    // 共有の会場Wi-Fiでもログインできる幅にする。コード自体は推測できない長さ。
    if (!await checkSubmissionLimit('mobile-oauth-exchange', request.headers.get('cf-connecting-ip') || 'local')) {
      return NextResponse.json({ error: '少し待ってから、もう一度お試しください。' }, { status: 429 });
    }
    const body = await request.json() as { code?: unknown; state?: unknown };
    const session = await consumeMobileOAuthHandoff(typeof body.code === 'string' ? body.code : '', typeof body.state === 'string' ? body.state : '');
    return NextResponse.json(session, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'ログインできませんでした。' }, { status: 400 });
  }
}
