import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { mobileAppStateFromBytes } from './app-state';
import { apiBaseUrl, authApi } from './api';

// Googleはアプリ内WebViewのログインを拒否する。システムの認証ブラウザで開き、
// 既存のWebコールバックのあと memberhub://auth へ戻す。スキームは app.config.ts と同じ。
WebBrowser.maybeCompleteAuthSession();

export const mobileAuthRedirect = 'memberhub://auth';

const oauthErrors: Record<string, string> = {
  notmember: 'このアカウントは会員登録されていません。登録済みのGoogle・LINE・メールでお試しください。解決しない場合はサポートへお問い合わせください。',
  denied: '現在、このアカウントではご利用いただけません。運営窓口へお問い合わせください。',
  failed: 'ログインを完了できませんでした。もう一度お試しください。',
  unconfigured: 'ただいまこのログイン方法をご利用いただけません。運営窓口へお問い合わせください。',
  line_unlinked: 'このLINEは連携されていません。登録したGoogleアカウント、またはメールの認証コードでログインしてください。',
  line_canceled: 'ログインを中断しました。',
  line_pending: 'LINEの確認が終わっていません。しばらくしてから、もう一度お試しください。',
  line_conflict: 'このLINEは別のアカウントに連携されています。登録したGoogleアカウント、またはメールの認証コードでログインしてください。',
  line_failed: 'LINEログインを完了できませんでした。もう一度お試しください。',
};

async function appState() {
  // iOS / Android の Hermes には Web Crypto のグローバルが無い。
  // それを読むと「Property 'crypto' doesn't exist」で、ボタンを押した瞬間にログインが止まる。
  // PKCE と nonce はサーバーが作る。アプリが作るのは戻り照合用の app_state だけ。
  const bytes = await Crypto.getRandomBytesAsync(32);
  return mobileAppStateFromBytes(bytes);
}

function authError(code: string) {
  return oauthErrors[code] ?? oauthErrors.failed;
}

export async function signInWithProvider(provider: 'google' | 'line') {
  if (!apiBaseUrl) throw new Error('ログイン先が設定されていません。');
  const state = await appState();
  const start = provider === 'google'
    ? `${apiBaseUrl}/api/auth/google/start?client=app&app_state=${encodeURIComponent(state)}`
    : `${apiBaseUrl}/api/auth/line/start?client=app&app_state=${encodeURIComponent(state)}`;
  const result = await WebBrowser.openAuthSessionAsync(start, mobileAuthRedirect);
  if (result.type === 'cancel' || result.type === 'dismiss') throw new Error('ログインを中断しました。');
  if (result.type !== 'success' || !result.url.startsWith(mobileAuthRedirect)) {
    throw new Error('ログインを完了できませんでした。もう一度お試しください。');
  }
  const params = new URLSearchParams(result.url.split('?')[1] ?? '');
  if (params.get('state') !== state) throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  const error = params.get('error');
  if (error) throw new Error(authError(error));
  const code = params.get('code') ?? '';
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(code)) throw new Error('ログインを完了できませんでした。もう一度お試しください。');
  return authApi.exchangeOAuth(code, state);
}

export async function lineLoginEnabled() {
  try {
    const config = await authApi.lineConfig();
    return config.login === true;
  } catch {
    return false;
  }
}
