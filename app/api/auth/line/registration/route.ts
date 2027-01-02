import { requireFeatureMaterialConsent } from '@/app/feature-material-consent';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/app/app-auth';
import { isMobileLineSignupClient, lineLiffId, lineLiffReady, lineSignupReady } from '@/app/line-auth';
import { mobileAppReturnPath, mobileSignupAppState } from '@/app/mobile-oauth';
import { SIGNUP_HOME_INSTALL_COOKIE, signupHomeInstallCookieOptions } from '@/app/signup-home-install';
import { createMobileOAuthHandoff, revokeMobileSession } from '@/db/data';
import { LINE_LOGIN_SIGNUP_COOKIE, LINE_LOGIN_SIGNUP_EXPIRED, completeLineLoginSignup, lineLoginSignupCookieOptions } from '@/db/line-login-signup';
import { allowLineSignupSubmission, issueLineSignupHandoff, isSafeLineSignupNext, LINE_SIGNUP_BROWSER_COOKIE, lineLiffSignupUrl, lineSignupStartPath, startLineSignup } from '@/db/line-signup';
import { lineMessages } from '@/app/line-messages';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return NextResponse.json({ error: '送信元を確認してください。' }, { status: 403, headers });
  if (!lineSignupReady()) return NextResponse.json({ error: 'LINE登録は現在ご利用いただけません。' }, { status: 503, headers });
  try {
    const body = await boundedJson(request);
    requireFeatureMaterialConsent(body.featureMaterialConsentVersion);
    if (body.action === 'complete') return completeFromLogin(request, body);
    if (body.action !== 'start' && body.action !== 'request') throw new Error('登録操作を確認してください。');
    if (!await allowLineSignupSubmission(request.headers.get('cf-connecting-ip') || 'local', 'start')) return NextResponse.json({ error: '操作が集中しています。10分ほど待ってから再試行してください。' }, { status: 429, headers });
    const browser = cookieValue(request, LINE_SIGNUP_BROWSER_COOKIE);
    const appState = mobileSignupAppState(typeof body.client === 'string' ? body.client : '', typeof body.appState === 'string' ? body.appState : '');
    if ((body.client === 'app' || body.appState) && !appState) throw new Error('登録を最初からやり直してください。');
    const result = await startLineSignup({ name: body.name, email: body.email, invite: body.invite, consent: body.consent, featureMaterialConsentVersion: body.featureMaterialConsentVersion, lineConsent: body.lineConsent, mailConsent: body.mailConsent, draftId: body.draftId, appState }, browser);
    const mobile = isMobileLineSignupClient(request.headers.get('user-agent') || '');
    const liffId = lineLiffId();
    const next = mobile && lineLiffReady()
      ? lineLiffSignupUrl(liffId, await issueLineSignupHandoff(result.draftId))
      : lineSignupStartPath(result.draftId);
    if (!isSafeLineSignupNext(next)) throw new Error('登録を最初からやり直してください。');
    const response = NextResponse.json({ draftId: result.draftId, next }, { headers });
    response.cookies.set(LINE_SIGNUP_BROWSER_COOKIE, result.browserToken, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 1200 });
    return response;
  } catch (error) {
    return NextResponse.json({ error: registrationError(error) }, { status: 400, headers });
  }
}

async function completeFromLogin(request: Request, body: Record<string, unknown>) {
  if (!await allowLineSignupSubmission(request.headers.get('cf-connecting-ip') || 'local', 'start')) {
    return NextResponse.json({ error: '操作が集中しています。10分ほど待ってから再試行してください。' }, { status: 429, headers });
  }
  const pendingCookie = cookieValue(request, LINE_LOGIN_SIGNUP_COOKIE);
  try {
    const result = await completeLineLoginSignup(pendingCookie, {
      name: body.name, email: body.email, invite: body.invite, consent: body.consent, featureMaterialConsentVersion: body.featureMaterialConsentVersion, lineConsent: body.lineConsent, mailConsent: body.mailConsent,
    });
    if (result.appState) {
      try {
        const handoff = await createMobileOAuthHandoff(result.session.token, result.session.expiresAt, result.appState);
        const next = mobileAppReturnPath({ code: handoff, state: result.appState });
        const response = NextResponse.json({ next }, { headers });
        clearPendingCookie(response);
        return response;
      } catch {
        await revokeMobileSession(result.session.token);
        throw new Error('登録を完了できませんでした。もう一度お試しください。');
      }
    }
    const response = NextResponse.json({ next: '/register/complete' }, { headers });
    clearPendingCookie(response);
    response.cookies.set(SESSION_COOKIE, result.session.token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', expires: new Date(result.session.expiresAt) });
    response.cookies.set(SIGNUP_HOME_INSTALL_COOKIE, result.session.memberId, signupHomeInstallCookieOptions);
    return response;
  } catch (error) {
    const response = NextResponse.json({ error: registrationError(error) }, { status: 400, headers });
    if (error instanceof Error && error.message === LINE_LOGIN_SIGNUP_EXPIRED) clearPendingCookie(response);
    return response;
  }
}

function cookieValue(request: Request, name: string) {
  return request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`))?.slice(name.length + 1) || '';
}

function clearPendingCookie(response: NextResponse) {
  response.cookies.set(LINE_LOGIN_SIGNUP_COOKIE, '', lineLoginSignupCookieOptions(0));
}

function registrationError(error: unknown) {
  const reason = error instanceof Error ? error.message : '';
  if (reason === 'line_existing') return lineMessages.line_existing;
  if (reason === 'line_draft') return lineMessages.line_draft;
  if (reason === 'line_failed') return '登録を完了できませんでした。もう一度お試しください。';
  return reason || '登録できませんでした。';
}

async function boundedJson(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Error('入力形式を確認してください。');
  const limit = 4096;
  if (Number(request.headers.get('content-length')) > limit) throw new Error('入力が長すぎます。');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('入力を確認してください。');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new Error('入力が長すぎます。'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let body: unknown;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('入力を確認してください。'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('入力を確認してください。');
  return body as Record<string, unknown>;
}
