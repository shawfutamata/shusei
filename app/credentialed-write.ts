/**
 * 書き込みAPIの送信元チェック。
 *
 * Webは Cookie をブラウザが勝手に付けるので、同じサイトからのリクエストだけ通す。
 * アプリは Cookie を持たず、Authorization: Bearer を自分で付ける。
 * Bearer は別サイトから自動では付かないので、オリジンが無くても通してよい。
 * トークンが本物かどうかは、このあとのログイン確認が決める。
 */
export function allowsCredentialedWrite(request: { url: string; headers: { get(name: string): string | null } }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') {
    try {
      if (origin === new URL(request.url).origin) return true;
    } catch {
      return false;
    }
    return false;
  }
  const authorization = request.headers.get('authorization') ?? '';
  return /^Bearer\s+\S/.test(authorization);
}
