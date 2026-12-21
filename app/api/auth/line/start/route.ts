import { getLineLinkCheckOwner, lineLinkCheckWindow, LINE_LINK_CHECK_PATH } from '@/app/line-link-check';
import { env } from 'cloudflare:workers';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSessionCookieToken } from '@/app/app-auth';
import { LINE_BROWSER_COOKIE, LINE_SETTINGS_PATH, lineLoginReady, lineRedirectUri, lineSignupReady, lineMessagingReady, lineRecoveryReady } from '@/app/line-auth';
import { consumeLineFlow, createLineFlow, type LineFlow } from '@/db/line-accounts';
import { hashMobileSecret, getMobileSessionAccess } from '@/db/data';
import { verifiedLineSignup, LINE_SIGNUP_BROWSER_COOKIE } from '@/db/line-signup';
import { LINE_PRIVACY_COOKIE, readLinePrivacyGrant } from '@/db/line-privacy';
import { getLineTestOwner } from '@/app/line-test-auth';
import { lineTestReadyForMember } from '@/app/line-test-config';
import { getLineTestStatus } from '@/db/line-test';
import { checkSubmissionLimit } from '@/db/meetings';
import { mobileLinePrefillReady } from '@/app/mobile-line-prefill';
import { nativeRegistrationEnabled, readLineRegistrationBinding } from '@/app/mobile-registration';
import { isMobileAppState, redirectToMobileApp } from '@/app/mobile-oauth';
export async function GET(request: Request) {
  const url = new URL(request.url), signup = url.searchParams.get('signup') === '1';
  // アプリはWebと同じLINEコールバックへ戻し、ログイン後だけ memberhub://auth へ渡す。
  if (url.searchParams.get('client') === 'app') {
    if (url.searchParams.get('prefill') === '1') {
      const [state, browser, extra] = (url.searchParams.get('start') || '').split('.');
      if (signup || extra !== undefined || !state || !browser || !mobileLinePrefillReady()) return redirectToMobileApp({ error: 'failed' });
      const flow = await consumeLineFlow(state, browser, 'app_prefill_start');
      const binding = flow?.mode === 'app_prefill_start' ? await readLineRegistrationBinding(flow.sessionHash) : null;
      if (!flow || !binding) return redirectToMobileApp({ error: 'failed' });
      return start(request, 'app_prefill', '', flow.sessionHash, '/', '');
    }
    if (signup) {
      const [state, browser, extra] = (url.searchParams.get('start') || '').split('.');
      if (extra !== undefined || !state || !browser || !nativeRegistrationEnabled() || !lineSignupReady()) return redirectToMobileApp({ error: 'failed' });
      const flow = await consumeLineFlow(state, browser, 'app_signup_start');
      const binding = flow?.mode === 'app_signup_start' ? await readLineRegistrationBinding(flow.sessionHash) : null;
      if (!flow || !binding) return redirectToMobileApp({ error: 'failed' });
      if (!await verifiedLineSignup(flow.draftId)) return redirectToMobileApp({ error: 'line_draft', state: binding.appState });
      return start(request, 'signup', '', flow.sessionHash, '/', flow.draftId);
    }
    const appState = url.searchParams.get('app_state') || '';
    if (!isMobileAppState(appState)) return redirectToMobileApp({ error: 'failed', ...(isMobileAppState(appState) ? { state: appState } : {}) });
    if (!lineLoginReady()) return redirectToMobileApp({ error: 'unconfigured', state: appState });
    return start(request, 'login', '', '', '/', appState);
  }
  if (!lineLoginReady() || (signup && !lineSignupReady())) return failure(request, signup ? '/register?login=line_unconfigured' : '/login/member?login=line_unconfigured');
  const draft = signup ? url.searchParams.get('draft') || '' : '';
  if (signup) {
    const saved = await verifiedLineSignup(draft, (await cookies()).get(LINE_SIGNUP_BROWSER_COOKIE)?.value || '');
    if (!saved) return failure(request, '/register?login=line_draft');
  }
  return start(request, signup ? 'signup' : 'login', '', '', url.searchParams.get('return_to') || '/', draft);
}
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return NextResponse.json({ error: '送信元を確認してください。' }, { status: 403 });
  const body = await request.formData();
  if (body.get('action') === 'owner_link_check') {
    const owner = await getLineLinkCheckOwner();
    if (!owner) return new Response('Not found', { status: 404 });
    const token = await getSessionCookieToken(), access = token ? await getMobileSessionAccess(token) : null;
    if (!token || !access?.membership.canUseApp || access.user.userId !== owner.userId) return failure(request, `${LINE_LINK_CHECK_PATH}?line=line_session`);
    if (body.get('consent') !== 'yes') return failure(request, `${LINE_LINK_CHECK_PATH}?line=line_consent`);
    return start(request, 'owner_link_check', owner.userId, await hashMobileSecret(token), LINE_LINK_CHECK_PATH, lineLinkCheckWindow(), request.headers.get('accept') === 'application/json');
  }
  if (body.get('action') === 'test_link') {
    const owner = await getLineTestOwner();
    if (!owner || !lineTestReadyForMember(owner.userId)) return new Response('Not found', { status: 404 });
    const token = await getSessionCookieToken(), access = token ? await getMobileSessionAccess(token) : null;
    if (!token || !access?.membership.canUseApp || access.user.userId !== owner.userId) return failure(request, '/admin/line-test?line=line_session');
    if (body.get('consent') !== 'yes') return failure(request, '/admin/line-test?line=line_consent');
    if ((await getLineTestStatus(owner.userId)).closed) return failure(request, '/admin/line-test?line=line_failed');
    return start(request, 'test_link', owner.userId, await hashMobileSecret(token), '/admin/line-test', '', request.headers.get('accept') === 'application/json');
  }
  if (body.get('action') === 'unlink_recovery') {
    if (!lineRecoveryReady()) return failure(request, '/account/privacy?line=line_unconfigured');
    const token = (await cookies()).get(LINE_PRIVACY_COOKIE)?.value || '', grant = await readLinePrivacyGrant(token);
    if (!grant || body.get('consent') !== 'yes') return failure(request, '/account/privacy?line=line_session');
    return start(request, 'unlink_recovery', grant.memberId, await hashMobileSecret(token), '/account/privacy', '', request.headers.get('accept') === 'application/json');
  }
  if (!lineLoginReady()) return failure(request, `${LINE_SETTINGS_PATH}?line=line_unconfigured`);
  const token = await getSessionCookieToken(), access = token ? await getMobileSessionAccess(token) : null;
  if (!access?.membership.canUseApp || !token) return failure(request, '/login/member?return_to=%2Fsettings%2Fline');
  if (body.get('consent') !== 'yes') return failure(request, `${LINE_SETTINGS_PATH}?line=line_consent`);
  const preferences = body.get('action') === 'preferences';
  if (preferences && !lineMessagingReady()) return failure(request, `${LINE_SETTINGS_PATH}?line=line_unconfigured`);
  return start(request, preferences ? 'preferences' : 'link', access.user.userId, await hashMobileSecret(token), LINE_SETTINGS_PATH, preferences ? JSON.stringify({ message: body.get('message') === 'yes', offer: body.get('offer') === 'yes' }) : '', request.headers.get('accept') === 'application/json');
}
async function start(request: Request, mode: Exclude<LineFlow['mode'], 'app_signup_start' | 'app_prefill_start' | 'app_prefill_return'>, memberId: string, sessionHash: string, returnTo: string, draftId: string, jsonResponse = false) {
  if (!await checkSubmissionLimit('line-auth', `start:${request.headers.get('cf-connecting-ip') || 'local'}`)) return NextResponse.json({ error: '少し待って再試行してください。' }, { status: 429 });
  const flow = await createLineFlow({ mode, memberId, sessionHash, returnTo, draftId });
  const authorize = new URL('https://access.line.me/oauth2/v2.1/authorize');
  const params = { response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: lineRedirectUri(), state: flow.state,
    scope: mode === 'app_prefill' ? 'openid profile' : 'openid', nonce: flow.nonce,
    code_challenge: flow.challenge, code_challenge_method: 'S256' };
  for (const [key, value] of Object.entries(params)) authorize.searchParams.set(key, value);
  const response = jsonResponse ? NextResponse.json({ authorizeUrl: authorize.toString() }) : NextResponse.redirect(authorize, 303);
  response.headers.set('Cache-Control', 'no-store'); response.headers.set('Referrer-Policy', 'no-referrer');
  response.cookies.set(LINE_BROWSER_COOKIE, flow.browser, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 600 });
  return response;
}
function failure(request: Request, path: string) { return NextResponse.redirect(new URL(path, request.url), 303); }
