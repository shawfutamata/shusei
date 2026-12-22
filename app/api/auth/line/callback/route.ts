import { getLineLinkCheckOwner, lineLinkCheckReady, lineLinkCheckWindow, LINE_LINK_CHECK_PATH } from '@/app/line-link-check';
import { getLineTestOwner } from '@/app/line-test-auth';
import { lineTestReadyForMember } from '@/app/line-test-config';
import { getLineTestStatus } from '@/db/line-test';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSessionCookieToken, SESSION_COOKIE } from '@/app/app-auth';
import { LINE_BROWSER_COOKIE, LINE_SETTINGS_PATH, exchangeLineCode, lineLoginReady, lineSignupReady, lineRecoveryReady, type LineIdentity } from '@/app/line-auth';
import { isMobileAppState, redirectToMobileApp, redirectToMobileAppReturnPage } from '@/app/mobile-oauth';
import { consumeLineFlow, linkLineAccount, loginWithLine, registerWithLine, setLinePreferences, removeLineAccount } from '@/db/line-accounts';
import { storeLineAuthorization, recoverLineDeauthorization, requestLineDeauthorization } from '@/db/line-authorization';
import { LINE_PRIVACY_COOKIE, readLinePrivacyGrant, removeLinePrivacyGrants } from '@/db/line-privacy';
import { LINE_SIGNUP_BROWSER_COOKIE, lineSignupAppState } from '@/db/line-signup';
import { LINE_LOGIN_SIGNUP_COOKIE, createLineLoginSignupPending, lineLoginSignupCookieOptions } from '@/db/line-login-signup';
import { createMobileOAuthHandoff, getMobileSessionAccess, hashMobileSecret, revokeMobileSession } from '@/db/data';
import { SIGNUP_HOME_INSTALL_COOKIE, signupHomeInstallCookieOptions } from '@/app/signup-home-install';
export async function GET(request: Request) {
  const url = new URL(request.url), jar = await cookies();
  const flow = await consumeLineFlow(url.searchParams.get('state') || '', jar.get(LINE_BROWSER_COOKIE)?.value || '');
  const checking = flow?.mode === 'owner_link_check';
  const testing = flow?.mode === 'test_link';
  const settingFlow = flow?.mode === 'link' || flow?.mode === 'preferences' || testing || checking;
  const recovering = flow?.mode === 'unlink_recovery';
  const home = checking ? LINE_LINK_CHECK_PATH : testing ? '/admin/line-test' : recovering ? '/account/privacy' : settingFlow ? LINE_SETTINGS_PATH : flow?.mode === 'signup' ? '/register' : '/login/member';
  // ログイン用途の draft_id だけを、アプリが開始時に渡した照合値として扱う。登録用の下書きIDとは桁が違う。
  const mobileState = flow?.mode === 'login' && isMobileAppState(flow.draftId) ? flow.draftId : '';
  // LIFFでは元ブラウザのCookieが無い。登録下書きに残した照合値だけでアプリ起点かを判断する。
  const signupAppState = flow?.mode === 'signup' ? await lineSignupAppState(flow.draftId) : '';
  const fail = (error: string) => mobileState
    ? redirectApp({ error, state: mobileState })
    : signupAppState
    ? redirectAppSignup(request, { error, state: signupAppState })
    : redirect(request, `${home}?${settingFlow || recovering ? 'line' : 'login'}=${encodeURIComponent(error)}`);
  if (!flow || !(recovering ? lineRecoveryReady() : checking ? lineLinkCheckReady(flow.memberId) : testing ? lineTestReadyForMember(flow.memberId) : lineLoginReady()) || (flow.mode === 'signup' && !lineSignupReady())) return fail('line_failed');
  if (checking) {
    const owner = await getLineLinkCheckOwner(), token = await getSessionCookieToken();
    if (!owner || owner.userId !== flow.memberId || !token || await hashMobileSecret(token) !== flow.sessionHash
      || flow.draftId !== lineLinkCheckWindow()) return fail('line_session');
  }
  if (testing) {
    const owner = await getLineTestOwner(), token = await getSessionCookieToken();
    if (!owner || owner.userId !== flow.memberId || !token || await hashMobileSecret(token) !== flow.sessionHash
      || (await getLineTestStatus(owner.userId)).closed) return fail('line_session');
  }
  const code = url.searchParams.get('code');
  if (!code || code.length > 2048 || url.searchParams.has('error')) return fail('line_canceled');
  try {
    const identity = await exchangeLineCode(code, flow.verifier, flow.nonce);
    if (recovering) {
      const grantToken = jar.get(LINE_PRIVACY_COOKIE)?.value || '', grant = await readLinePrivacyGrant(grantToken);
      if (!grant || grant.memberId !== flow.memberId || await hashMobileSecret(grantToken) !== flow.sessionHash) return fail('line_session');
      const proof = { tokenHash: flow.sessionHash, purpose: 'unlink' as const };
      await recoverLineDeauthorization(flow.memberId, identity.sub, identity.accessToken, identity.expiresIn, proof);
      if (await requestLineDeauthorization(flow.memberId, proof) !== 'accepted') return fail('line_pending');
      await removeLineAccount(flow.memberId); await removeLinePrivacyGrants(flow.memberId, 'unlink');
      const token = await getSessionCookieToken(), access = token ? await getMobileSessionAccess(token, { skipLineAuthorization: true }) : null;
      const response = redirect(request, access ? `${LINE_SETTINGS_PATH}?line=line_removed` : '/login/member?login=line_removed');
      response.cookies.set(LINE_PRIVACY_COOKIE, '', {httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0});
      if (!access) response.cookies.set(SESSION_COOKIE, '', {httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0});
      return response;
    }
    if (settingFlow) {
      const token = await getSessionCookieToken(), access = token ? await getMobileSessionAccess(token) : null;
      if (!access?.membership.canUseApp || access.user.userId !== flow.memberId || !token || await hashMobileSecret(token) !== flow.sessionHash) return fail('line_session');
    }
    if (checking) {
      // LINEから戻る間の期限切れ・設定変更・セッション変更でも連携を保存しない。
      const owner = await getLineLinkCheckOwner();
      if (!owner || owner.userId !== flow.memberId || flow.draftId !== lineLinkCheckWindow()) return fail('line_session');
      await linkLineAccount(flow.memberId, identity, async () => {
        const latest = await getLineLinkCheckOwner();
        return Boolean(latest && latest.userId === flow.memberId && lineLinkCheckReady(flow.memberId) && flow.draftId === lineLinkCheckWindow());
      }, 'owner_link_check');
      return redirect(request, `${LINE_LINK_CHECK_PATH}?line=linked`);
    }
    if (testing) {
      const owner = await getLineTestOwner();
      if (!owner || owner.userId !== flow.memberId || !lineTestReadyForMember(owner.userId)
        || (await getLineTestStatus(owner.userId)).closed) return fail('line_session');
      await linkLineAccount(flow.memberId, identity);
      return redirect(request, '/admin/line-test?line=linked');
    }
    if (flow.mode === 'preferences') {
      const chosen = JSON.parse(flow.draftId) as { message: boolean; offer: boolean };
      await storeLineAuthorization(flow.memberId, identity.sub, identity.accessToken, identity.expiresIn);
      await setLinePreferences(flow.memberId, chosen.message, chosen.offer, { subject: identity.sub });
      return redirect(request, `${LINE_SETTINGS_PATH}?line=preferences_saved`);
    }
    if (flow.mode === 'link') { await linkLineAccount(flow.memberId, identity); return redirect(request, `${LINE_SETTINGS_PATH}?line=linked`); }
    if (flow.mode === 'login') {
      try {
        const session = await loginWithLine(identity);
        return finishLogin(request, session, mobileState, flow.returnTo);
      } catch (error) {
        const reason = error instanceof Error ? error.message : '';
        // 未連携LINEはログイン失敗にせず、本人確認済みのまま新規登録へ渡す。
        if (reason === 'line_unlinked' && lineSignupReady()) return startRegisterFromLogin(request, identity, mobileState);
        throw error;
      }
    }
    const session = await registerWithLine(identity, flow.draftId);
    if (mobileState) {
      try {
        const handoff = await createMobileOAuthHandoff(session.token, session.expiresAt, mobileState);
        return redirectApp({ code: handoff, state: mobileState });
      } catch {
        await revokeMobileSession(session.token);
        return redirectApp({ error: 'failed', state: mobileState });
      }
    }
    if (signupAppState) {
      try {
        const handoff = await createMobileOAuthHandoff(session.token, session.expiresAt, signupAppState);
        return redirectAppSignup(request, { code: handoff, state: signupAppState });
      } catch {
        await revokeMobileSession(session.token);
        return redirectAppSignup(request, { error: 'failed', state: signupAppState });
      }
    }
    const response = redirect(request, flow.mode === 'signup' ? '/register/complete' : flow.returnTo);
    response.cookies.set(LINE_SIGNUP_BROWSER_COOKIE, '', {httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0});
    response.cookies.set(SESSION_COOKIE, session.token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', expires: new Date(session.expiresAt) });
    if (flow.mode === 'signup') response.cookies.set(SIGNUP_HOME_INSTALL_COOKIE, session.memberId, signupHomeInstallCookieOptions);
    return response;
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (checking && ['line_check_used', 'line_check_storage'].includes(reason)) return fail(reason);
    return fail(['denied', 'line_conflict', 'line_unlinked', 'line_draft', 'line_email', 'line_existing', 'line_friend', 'line_consent', 'line_pending'].includes(reason) ? reason : 'line_failed');
  }
}
function redirect(request: Request, path: string) {
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  response.headers.set('Cache-Control', 'no-store'); response.headers.set('Referrer-Policy', 'no-referrer');
  response.cookies.set(LINE_BROWSER_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
function redirectApp(params: { code?: string; state?: string; error?: string }) {
  const response = redirectToMobileApp(params);
  response.cookies.set(LINE_BROWSER_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
function redirectAppSignup(request: Request, params: { code?: string; state?: string; error?: string }) {
  const response = redirectToMobileAppReturnPage(request, params);
  response.cookies.set(LINE_BROWSER_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  response.cookies.set(LINE_SIGNUP_BROWSER_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
async function finishLogin(request: Request, session: { token: string; expiresAt: string; memberId: string }, mobileState: string, returnTo: string) {
  if (mobileState) {
    try {
      const handoff = await createMobileOAuthHandoff(session.token, session.expiresAt, mobileState);
      return redirectApp({ code: handoff, state: mobileState });
    } catch {
      await revokeMobileSession(session.token);
      return redirectApp({ error: 'failed', state: mobileState });
    }
  }
  const response = redirect(request, returnTo);
  response.cookies.set(LINE_SIGNUP_BROWSER_COOKIE, '', {httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0});
  response.cookies.set(SESSION_COOKIE, session.token, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', expires: new Date(session.expiresAt) });
  return response;
}
async function startRegisterFromLogin(request: Request, identity: LineIdentity, mobileState: string) {
  const pending = await createLineLoginSignupPending(identity, mobileState);
  const path = mobileState
    ? `/register?from=line&client=app&app_state=${encodeURIComponent(mobileState)}`
    : '/register?from=line';
  const response = redirect(request, path);
  response.cookies.set(LINE_LOGIN_SIGNUP_COOKIE, pending.cookie, lineLoginSignupCookieOptions());
  return response;
}
