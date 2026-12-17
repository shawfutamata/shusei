/**
 * アプリが自分で作る OAuth の照合値。
 * サーバーの `isMobileAppState`（43〜128文字の URL-safe な文字列）と同じ形にする。
 * Hermes には Web Crypto も `btoa` も無いので、ここではバイト列を自分で符号化する。
 */
const BASE64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const APP_STATE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let output = '';
  const length = bytes.length;
  let index = 0;
  while (index + 3 <= length) {
    const triple = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2];
    output += BASE64_URL[(triple >> 18) & 63];
    output += BASE64_URL[(triple >> 12) & 63];
    output += BASE64_URL[(triple >> 6) & 63];
    output += BASE64_URL[triple & 63];
    index += 3;
  }
  const remaining = length - index;
  if (remaining === 1) {
    const triple = bytes[index] << 16;
    output += BASE64_URL[(triple >> 18) & 63];
    output += BASE64_URL[(triple >> 12) & 63];
  } else if (remaining === 2) {
    const triple = (bytes[index] << 16) | (bytes[index + 1] << 8);
    output += BASE64_URL[(triple >> 18) & 63];
    output += BASE64_URL[(triple >> 12) & 63];
    output += BASE64_URL[(triple >> 6) & 63];
  }
  return output;
}

/** 32バイトの乱数を、ログインの往復で照合できる app_state にする。 */
export function mobileAppStateFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 32) throw new Error('ログインの確認に失敗しました。');
  const state = bytesToBase64Url(bytes);
  if (!APP_STATE_PATTERN.test(state)) throw new Error('ログインの確認に失敗しました。');
  return state;
}
