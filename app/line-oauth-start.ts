import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { LINE_BROWSER_COOKIE, lineRedirectUri } from '@/app/line-auth';
import { createLineFlow } from '@/db/line-accounts';
import { checkSubmissionLimit } from '@/db/meetings';

export async function beginLineAuthorization(
  request: Request,
  mode: 'login' | 'link' | 'signup' | 'preferences' | 'unlink_recovery' | 'test_link' | 'owner_link_check',
  memberId: string,
  sessionHash: string,
  returnTo: string,
  draftId: string,
  jsonResponse = false,
) {
  if (!await checkSubmissionLimit('line-auth', `start:${request.headers.get('cf-connecting-ip') || 'local'}`)) {
    return NextResponse.json({ error: '少し待って再試行してください。' }, { status: 429 });
  }
  const flow = await createLineFlow({ mode, memberId, sessionHash, returnTo, draftId });
  const authorize = new URL('https://access.line.me/oauth2/v2.1/authorize');
  const params = { response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: lineRedirectUri(), state: flow.state,
    scope: 'openid', nonce: flow.nonce,
    code_challenge: flow.challenge, code_challenge_method: 'S256' };
  for (const [key, value] of Object.entries(params)) authorize.searchParams.set(key, value);
  const response = jsonResponse ? NextResponse.json({ authorizeUrl: authorize.toString() }) : NextResponse.redirect(authorize, 303);
  response.headers.set('Cache-Control', 'no-store'); response.headers.set('Referrer-Policy', 'no-referrer');
  response.cookies.set(LINE_BROWSER_COOKIE, flow.browser, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 600 });
  return response;
}
