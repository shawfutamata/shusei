import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { mobileAppStateFromBytes } from './app-state';
import { apiBaseUrl, authApi } from './api';

// Googleはアプリ内WebViewのログインを拒否する。システムの認証ブラウザで開き、
// 既存のWebコールバックのあと memberhub://auth へ戻す。スキームは app.config.ts と同じ。
WebBrowser.maybeCompleteAuthSession();

export const mobileAuthRedirect = 'memberhub://auth';
const pendingStateKey = 'member-hub-pending-auth-state';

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

async function savePendingAppState(state: string) {
  await SecureStore.setItemAsync(pendingStateKey, state, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

async function loadPendingAppState() {
  return (await SecureStore.getItemAsync(pendingStateKey)) ?? '';
}

async function clearPendingAppState() {
  await SecureStore.deleteItemAsync(pendingStateKey);
}

async function exchangeAuthReturn(url: string, state: string) {
  if (!url.startsWith(mobileAuthRedirect)) throw new Error('ログインを完了できませんでした。もう一度お試しください。');
  const params = new URLSearchParams(url.split('?')[1] ?? '');
  if (params.get('state') !== state) throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  const error = params.get('error');
  if (error) throw new Error(authError(error));
  const code = params.get('code') ?? '';
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(code)) throw new Error('ログインを完了できませんでした。もう一度お試しください。');
  const session = await authApi.exchangeOAuth(code, state);
  await clearPendingAppState();
  return session;
}

async function openAppAuthSession(start: string, cancelMessage: string) {
  if (!apiBaseUrl) throw new Error('ログイン先が設定されていません。');
  const state = await appState();
  await savePendingAppState(state);
  const result = await WebBrowser.openAuthSessionAsync(start.replace('APP_STATE', encodeURIComponent(state)), mobileAuthRedirect);
  if (result.type === 'cancel' || result.type === 'dismiss') throw new Error(cancelMessage);
  if (result.type !== 'success') throw new Error('ログインを完了できませんでした。もう一度お試しください。');
  return exchangeAuthReturn(result.url, state);
}

export async function signInWithProvider(provider: 'google' | 'line') {
  const start = provider === 'google'
    ? `${apiBaseUrl}/api/auth/google/start?client=app&app_state=APP_STATE`
    : `${apiBaseUrl}/api/auth/line/start?client=app&app_state=APP_STATE`;
  return openAppAuthSession(start, 'ログインを中断しました。');
}

/** アプリから始めた新規登録。完了後はログインと同じワンタイムコードで戻す。 */
export async function registerFromApp() {
  return openAppAuthSession(
    `${apiBaseUrl}/register?client=app&app_state=APP_STATE`,
    '登録画面を閉じました。LINEで登録を続けている場合は、登録後に「TASUKIアプリを開く」を押してください。',
  );
}

/** LIFFのボタンなど、認証ブラウザの外から戻ったとき用。保存した照合値と一致したときだけ通す。 */
export async function completePendingAppAuth(url: string | null) {
  if (!url) return null;
  const pending = await loadPendingAppState();
  if (!pending) return null;
  const normalized = url.startsWith('memberhub:') ? url : `memberhub://${url.replace(/^\/+/, '')}`;
  if (!normalized.startsWith(mobileAuthRedirect)) return null;
  return exchangeAuthReturn(normalized, pending);
}

export type LineLoginAvailability = 'ready' | 'unavailable' | 'error';

/** 起動直後の一時的な通信失敗で、LINEボタンが押せないまま残らないようにする。 */
export async function loadLineLoginAvailability(attempts = 3, waitMs = 800): Promise<LineLoginAvailability> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const config = await authApi.lineConfig();
      return config.login === true ? 'ready' : 'unavailable';
    } catch {
      if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  return 'error';
}

export async function lineLoginEnabled() {
  return (await loadLineLoginAvailability()) === 'ready';
}
