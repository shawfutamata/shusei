import { NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';

/**
 * アプリのログイン戻り先。
 *
 * GoogleもLINEも、コールバックURLはWebと同じ `/api/auth/google/callback` と
 * `/api/auth/line/callback` のままにする。コンソールへ新しいURLを足さなくてよい。
 * ここで返すのは、そのコールバックが済んだあとのアプリ内スキームだけ。
 * `mobile/app.config.ts` の scheme と揃える。
 */
export const MOBILE_APP_AUTH_REDIRECT = 'memberhub://auth';

export const GOOGLE_CLIENT_COOKIE = 'google_oauth_client';
export const GOOGLE_APP_STATE_COOKIE = 'google_oauth_app_state';

const MOBILE_AUTH_ERRORS = new Set([
  'failed', 'notmember', 'denied', 'unconfigured',
  'line_unlinked', 'line_canceled', 'line_pending', 'line_conflict', 'line_failed',
]);

/** アプリが自分で作った照合値。OAuthのcodeとは別で、推測できない長さだけを許す。 */
export function isMobileAppState(value: string) {
  return /^[A-Za-z0-9_-]{43,128}$/.test(value);
}

export function mobileAuthError(value: string) {
  return MOBILE_AUTH_ERRORS.has(value) ? value : 'failed';
}

/**
 * アプリへ戻すURL。呼び出し側の文字列をそのままLocationにしない。
 * スキームとホストを固定し、載せる値も照合用の文字だけにする。
 */
export function mobileAuthLocation(params: { code?: string; state?: string; error?: string }) {
  const url = new URL(MOBILE_APP_AUTH_REDIRECT);
  if (params.code) {
    if (!isMobileAppState(params.code)) throw new Error('アプリへ戻せませんでした。');
    url.searchParams.set('code', params.code);
  }
  if (params.state) {
    if (!isMobileAppState(params.state)) throw new Error('アプリへ戻せませんでした。');
    url.searchParams.set('state', params.state);
  }
  if (params.error) url.searchParams.set('error', mobileAuthError(params.error));
  if (url.protocol !== 'memberhub:' || url.hostname !== 'auth' || url.username || url.password || url.port) {
    throw new Error('アプリへ戻せませんでした。');
  }
  const location = url.toString();
  if (!location.startsWith('memberhub://auth') || /[\s\\]/.test(location)) throw new Error('アプリへ戻せませんでした。');
  return location;
}

export function redirectToMobileApp(params: { code?: string; state?: string; error?: string }) {
  const response = NextResponse.redirect(mobileAuthLocation(params), 303);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

/** アプリ起点の新規登録だけが付ける印。通常のWeb登録URLには出さない。 */
export function mobileSignupAppState(client: string | null, appState: string | null) {
  return client === 'app' && isMobileAppState(appState ?? '') ? appState! : '';
}

export function mobileAppReturnPath(params: { code?: string; state?: string; error?: string }) {
  const location = mobileAuthLocation(params);
  const query = location.includes('?') ? location.slice(location.indexOf('?')) : '';
  return `/register/app-return${query}`;
}

/**
 * LINE内ブラウザは memberhub:// への自動遷移を止めることがある。
 * 同じワンタイムコードを載せた案内画面を出し、自動復帰と1タップ復帰の両方を残す。
 */
export function redirectToMobileAppReturnPage(request: Request, params: { code?: string; state?: string; error?: string }) {
  const response = NextResponse.redirect(new URL(mobileAppReturnPath(params), request.url), 303);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

async function handoffKey() {
  const pepper = env.AUTH_CODE_PEPPER || (import.meta.env.DEV ? 'local-development-pepper' : '');
  if (!pepper) throw new Error('認証用の秘密鍵が未設定です。');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mobile-oauth-handoff:v1:${pepper}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

function bytesToBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length > 4096) throw new Error('ログインの確認に失敗しました。');
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

/** セッショントークンそのものはディープリンクに載せない。引き換えまで短時間だけ暗号化する。 */
export async function sealMobileOAuthPayload(payload: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await handoffKey(), new TextEncoder().encode(payload)));
  return { iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(cipher) };
}

export async function openMobileOAuthPayload(ciphertext: string, iv: string) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64UrlToBytes(iv) }, await handoffKey(), base64UrlToBytes(ciphertext));
  return new TextDecoder().decode(plain);
}
