import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { mobileAppStateFromBytes } from './app-state';
import { apiBaseUrl, authApi, registrationApi, type LineRegistrationDraft } from './api';

// Googleはアプリ内WebViewのログインを拒否する。システムの認証ブラウザで開き、
// 既存のWebコールバックのあと memberhub://auth へ戻す。スキームは app.config.ts と同じ。
WebBrowser.maybeCompleteAuthSession();

export const mobileAuthRedirect = 'memberhub://auth';

const oauthErrors: Record<string, string> = {
  notmember: 'このGoogleアカウントは会員登録されていません。登録済みのアカウントでお試しください。解決しない場合はサポートへお問い合わせください。',
  denied: '現在、このアカウントではご利用いただけません。運営窓口へお問い合わせください。',
  failed: 'ログインを完了できませんでした。もう一度お試しください。',
  unconfigured: 'ただいまこのログイン方法をご利用いただけません。運営窓口へお問い合わせください。',
  line_unlinked: 'このLINEは連携されていません。登録したGoogleアカウントでログインしてください。',
  line_canceled: 'ログインを中断しました。',
  line_mismatch: '先ほど表示名を読み込んだLINEと異なります。同じLINEアカウントでやり直すか、手入力で登録してください。',
  line_draft: '確認の有効期限が切れました。新規登録をやり直してください。',
  line_existing: '登録済みのLINEアカウントです。ログインからお進みください。',
  line_pending: 'LINEの確認が終わっていません。しばらくしてから、もう一度お試しください。',
  line_conflict: 'このLINEは別のアカウントに連携されています。登録したGoogleアカウントでログインしてください。',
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
  return openProviderSession(start, state, state, false);
}

async function openProviderSession(start: string, state: string, exchangeProof: string, signup: boolean) {
  return authApi.exchangeOAuth(await browserHandoff(start, state, signup), exchangeProof);
}

async function browserHandoff(start: string, state: string, signup: boolean) {
  const action = signup ? '登録' : 'ログイン';
  const result = await WebBrowser.openAuthSessionAsync(start, mobileAuthRedirect);
  if (result.type === 'cancel' || result.type === 'dismiss') throw new Error(`${action}を中断しました。`);
  if (result.type !== 'success' || !result.url.startsWith(mobileAuthRedirect + '?')) {
    throw new Error(`${action}を完了できませんでした。もう一度お試しください。`);
  }
  const params = new URLSearchParams(result.url.split('?')[1] ?? '');
  if (params.get('state') !== state) throw new Error(`${action}の確認に失敗しました。もう一度お試しください。`);
  const error = params.get('error');
  if (error) throw new Error(signup && (error === 'failed' || error === 'line_failed') ? '登録を完了できませんでした。もう一度お試しください。' : authError(error));
  const code = params.get('code') ?? '';
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(code)) throw new Error(`${action}を完了できませんでした。もう一度お試しください。`);
  return code;
}

export async function registerWithGoogle(consent: boolean, adult: boolean, invite?: string) {
  if (!apiBaseUrl) throw new Error('登録先が設定されていません。');
  const [state, exchangeProof] = await Promise.all([appState(), appState()]);
  const { draft } = await registrationApi.google({ appState: state, exchangeProof }, consent, adult, invite);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(draft)) throw new Error('登録を開始できませんでした。');
  return openProviderSession(`${apiBaseUrl}/api/auth/google/start?client=app&signup=1&draft=${draft}&app_state=${encodeURIComponent(state)}`, state, exchangeProof, true);
}

export async function registerWithLine(draft: LineRegistrationDraft, code: string | undefined, onEmailVerified: () => void, prefill?: string) {
  if (!apiBaseUrl) throw new Error('登録先が設定されていません。');
  const [state, exchangeProof] = await Promise.all([appState(), appState()]);
  const binding = { appState: state, exchangeProof };
  const { start } = code === undefined ? await registrationApi.startLine(draft, binding, prefill) : await registrationApi.verifyLine(draft, binding, code, prefill);
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(start)) throw new Error('登録を開始できませんでした。');
  if (code !== undefined) onEmailVerified();
  return openProviderSession(`${apiBaseUrl}/api/auth/line/start?client=app&signup=1&start=${start}`, state, exchangeProof, true);
}

export async function prefillWithLine(consent: boolean, adult: boolean, profileConsent: boolean) {
  if (!apiBaseUrl) throw new Error('登録先が設定されていません。');
  const [state, exchangeProof] = await Promise.all([appState(), appState()]);
  const result = await registrationApi.startLinePrefill({ appState: state, exchangeProof }, consent, adult, profileConsent);
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(result.start)) throw new Error('LINEの表示名を読み込めませんでした。');
  const code = await browserHandoff(`${apiBaseUrl}/api/auth/line/start?client=app&prefill=1&start=${result.start}`, state, true);
  return registrationApi.exchangeLinePrefill(code, exchangeProof);
}

export async function lineLoginEnabled() {
  try {
    const config = await authApi.lineConfig();
    return config.login === true;
  } catch {
    return false;
  }
}
