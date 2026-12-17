import { NextResponse } from 'next/server';
import { readUnsubscribeBody } from '@/app/mail-render';
import { unsubscribeNewsletter } from '@/db/mail-campaigns';

/** 開いただけでは止めない。メールの自動巡回がGETしても、配信は止まらない。 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') || '';
  const page = new URL('/mail/unsubscribe', request.url);
  if (token) page.searchParams.set('token', token);
  return NextResponse.redirect(page, 303);
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const raw = await request.text();
  let parsed: { token: string; confirm: boolean; oneClick: boolean };
  try {
    parsed = readUnsubscribeBody(request.headers.get('content-type') || '', raw, url.searchParams.get('token') || '');
  } catch {
    return NextResponse.json({ error: '確認が必要です。' }, { status: 400 });
  }
  if (!parsed.confirm) {
    return NextResponse.json({ error: '配信を止めるには、確認が必要です。' }, { status: 400 });
  }
  const ok = parsed.token ? await unsubscribeNewsletter(parsed.token) : false;
  if (parsed.oneClick) return new Response(ok ? 'ok' : 'invalid', { status: ok ? 200 : 400 });
  const page = new URL('/mail/unsubscribe', request.url);
  page.searchParams.set(ok ? 'done' : 'error', '1');
  return NextResponse.redirect(page, 303);
}
