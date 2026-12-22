/**
 * Webのメールログインは Cookie を発行するので、同じサイトからの操作だけ通す。
 *
 * ブラウザの fetch は POST に Origin を付ける。古い環境で Origin が無いときは
 * Referer のオリジンで見る。どちらも無い・一致しない要求は、会員の有無を
 * 調べる前に止める。アプリの Bearer 経路とは別の入口なので、オリジン無しは通さない。
 */
export function isSameSiteBrowserRequest(request: { url: string; headers: { get(name: string): string | null } }) {
  const expected = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') {
    try {
      return origin === expected;
    } catch {
      return false;
    }
  }
  const referer = request.headers.get('referer');
  if (!referer) return false;
  try {
    return new URL(referer).origin === expected;
  } catch {
    return false;
  }
}
