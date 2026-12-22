import { NextResponse } from 'next/server';
import { requestWebMemberAuthCode } from '@/db/data';
import { isSameSiteBrowserRequest } from '@/app/web-auth-origin';

export async function POST(request: Request) {
  if (!isSameSiteBrowserRequest(request)) {
    return NextResponse.json({ error: '送信元を確認してください。' }, { status: 403 });
  }
  try {
    const body = await request.json() as { email?: unknown };
    const email = typeof body.email === 'string' ? body.email : '';
    await requestWebMemberAuthCode(email);
    // 登録の有無で文言を変えない。届いたかどうかは受信箱で確かめてもらう。
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '認証コードを送信できませんでした。' }, { status: 400 });
  }
}
