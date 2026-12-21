import {meeting} from '@/db/meetings';
import {consumeNativeGoogleSignupDraft, startMeetingAccount} from '@/db/meeting-accounts';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/app/app-auth';
import { GOOGLE_PROFILE_COOKIE, GOOGLE_MEETING_COOKIE, GOOGLE_INVITE_COOKIE, GOOGLE_RETURN_COOKIE, GOOGLE_SIGNUP_COOKIE, GOOGLE_STATE_COOKIE, exchangeGoogleCode, googleRedirectUri, safeReturnPath } from '@/app/google-auth';
import { GOOGLE_APP_STATE_COOKIE, GOOGLE_CLIENT_COOKIE, isMobileAppState, redirectToMobileApp } from '@/app/mobile-oauth';
import { createMobileOAuthHandoff, revokeMobileSession, startMemberSessionByEmail } from '@/db/data';
import { memberLoginPath } from '@/app/auth-return';
import { nativeRegistrationEnabled, openRegistrationBinding } from '@/app/mobile-registration';
import { SIGNUP_HOME_INSTALL_COOKIE, signupHomeInstallCookieOptions } from '@/app/signup-home-install';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const expectedState = jar.get(GOOGLE_STATE_COOKIE)?.value ?? '';
  const inviteCode = jar.get(GOOGLE_INVITE_COOKIE)?.value ?? '';
  const directSignup = jar.get(GOOGLE_SIGNUP_COOKIE)?.value === '1';
  // 入ってきた場所。無ければ掲示板のトップ。
  const back = safeReturnPath(jar.get(GOOGLE_RETURN_COOKIE)?.value ?? '');
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code') ?? '';
  const clientApp = jar.get(GOOGLE_CLIENT_COOKIE)?.value === 'app';
  const appState = jar.get(GOOGLE_APP_STATE_COOKIE)?.value ?? '';
  const mobileState = clientApp && isMobileAppState(appState) ? appState : '';
  const redirectToApp = (params: { code?: string; state?: string; error?: string }) => clearGoogleOauthCookies(redirectToMobileApp(params));
  // 新規登録の認証失敗は登録画面へ戻す。会員ログインへ迷い込ませない。
  // アプリから始めたときだけ、同じ失敗をアプリのスキームへ返す。
  const authFailure = () => clientApp
    ? redirectToApp(mobileState ? { error: 'failed', state: mobileState } : { error: 'failed' })
    : directSignup && !jar.get(GOOGLE_MEETING_COOKIE)?.value
    ? redirectHome(request, undefined, '/register?login=failed')
    : redirectHome(request, 'failed', back);

  // stateが一致しなければ、こちらが始めたログインではない。
  if (!code || !state || state !== expectedState || (clientApp && directSignup && !nativeRegistrationEnabled())) {
    return authFailure();
  }

  let account;
  try {
    account = await exchangeGoogleCode(code, googleRedirectUri(request));
  } catch {
    return authFailure();
  }

  const meetingId=jar.get(GOOGLE_MEETING_COOKIE)?.value||'';
  if(meetingId && !clientApp) {
    if(!await meeting(meetingId))return redirectHome(request,'failed',back);
    const destination=back===`/meeting/${meetingId}/requests`?back:`/meeting/${meetingId}`;
    try {
      const started=await startMeetingAccount(account.email,account.name,meetingId,jar.get(GOOGLE_PROFILE_COOKIE)?.value||'');
      const response=redirectHome(request,undefined,destination);
      response.cookies.set(SESSION_COOKIE,started.token,{httpOnly:true,secure:true,sameSite:'lax',path:'/',expires:new Date(started.expiresAt)});
      return response;
    }catch{return redirectHome(request,'denied',destination);}
  }
  if (clientApp && directSignup) {
    if (!mobileState || meetingId || inviteCode) return authFailure();
    const draftId = jar.get(GOOGLE_PROFILE_COOKIE)?.value || '';
    let token = '';
    try {
      const draft = await consumeNativeGoogleSignupDraft(draftId, mobileState);
      const binding = draft && await openRegistrationBinding((JSON.parse(draft.profile) as { nativeRegistration?: unknown }).nativeRegistration);
      if (!draft || binding?.appState !== mobileState) return authFailure();
      const session = await startMeetingAccount(account.email, account.name, 'direct', draftId, draft);
      token = session.token;
      // 戻りURLに公開する値とは別の、アプリ内にだけ保持した照合値で交換する。
      const handoff = await createMobileOAuthHandoff(token, session.expiresAt, binding.exchangeProof);
      return redirectToApp({ code: handoff, state: mobileState });
    } catch {
      if (token) await revokeMobileSession(token).catch(() => undefined);
      return authFailure();
    }
  }
  if(!clientApp && directSignup&&jar.get(GOOGLE_PROFILE_COOKIE)?.value) {
    try{const started=await startMeetingAccount(account.email,account.name,'direct',jar.get(GOOGLE_PROFILE_COOKIE)!.value);
      const response=redirectHome(request,undefined,'/register/complete');
      response.cookies.set(SESSION_COOKIE,started.token,{httpOnly:true,secure:true,sameSite:'lax',path:'/',expires:new Date(started.expiresAt)});
      if (started.newMemberId) response.cookies.set(SIGNUP_HOME_INSTALL_COOKIE, started.newMemberId, signupHomeInstallCookieOptions);
      return response;
    }catch{return redirectHome(request,undefined,'/register?login=failed');}
  }
  let session;
  try {
    session = await startMemberSessionByEmail(account.email);
  } catch (error) {
    const denied = error instanceof Error && error.message.includes('利用権限');
    if (clientApp) return redirectToApp({ error: denied ? 'denied' : 'notmember', ...(mobileState ? { state: mobileState } : {}) });
    if (denied) {
      return redirectHome(request, directSignup ? 'pending' : 'denied', back);
    }
    // ログインは登録への同意ではない。退会直後のOAuth callbackからも
    // 勝手に会員を作り直さず、規約同意とdraftのある登録入口へ戻す。
    if (inviteCode || directSignup) {
      return redirectHome(request, undefined, inviteCode ? `/register?invite=${encodeURIComponent(inviteCode)}` : '/register');
    }
    return redirectHome(request, 'notmember', back);
  }

  if (clientApp) {
    if (!mobileState) {
      await revokeMobileSession(session.token);
      return redirectToApp({ error: 'failed' });
    }
    try {
      const handoff = await createMobileOAuthHandoff(session.token, session.expiresAt, mobileState);
      return redirectToApp({ code: handoff, state: mobileState });
    } catch {
      await revokeMobileSession(session.token);
      return redirectToApp({ error: 'failed', state: mobileState });
    }
  }

  const response = redirectHome(request, undefined, back.startsWith('/login/member') ? '/' : back);
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', expires: new Date(session.expiresAt),
  });
  return response;
}

function clearGoogleOauthCookies(response: NextResponse) {
  for (const name of [GOOGLE_PROFILE_COOKIE, GOOGLE_MEETING_COOKIE, GOOGLE_STATE_COOKIE, GOOGLE_INVITE_COOKIE, GOOGLE_SIGNUP_COOKIE, GOOGLE_RETURN_COOKIE, GOOGLE_CLIENT_COOKIE, GOOGLE_APP_STATE_COOKIE]) {
    response.cookies.set(name, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  }
  return response;
}

function redirectHome(request: Request, login?: string, back = '') {
  // Show failures in the login form and preserve the intended destination for retry.
  const survey=/^\/meeting\/[a-zA-Z0-9-]+(?:\/requests)?$/.test(back);
  const target = new URL(survey&&login?`${back}?login=${encodeURIComponent(login)}`:login && login !== 'early' && login !== 'invited'
    ? memberLoginPath(back, login)
    : login ? `/?login=${encodeURIComponent(login)}` : back || '/', request.url);
  return clearGoogleOauthCookies(NextResponse.redirect(target));
}
