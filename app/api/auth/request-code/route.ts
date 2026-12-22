import { NextResponse } from 'next/server';
import { isReviewEmailLogin, requestMobileAuthCode, reviewEmailLoginEnabled } from '@/db/data';

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: unknown };
    const email = typeof body.email === 'string' ? body.email : '';
    // Webの通常ログインはGoogleのまま。審査用の1アドレスだけ、アプリと同じコード経路を開く。
    if (!reviewEmailLoginEnabled() || !(await isReviewEmailLogin(email))) {
      return NextResponse.json({ error: 'WebのログインはGoogleをご利用ください。' }, { status: 403 });
    }
    await requestMobileAuthCode(email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '認証コードを送信できませんでした。' }, { status: 400 });
  }
}
