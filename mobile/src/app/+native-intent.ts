/** OAuthの戻り先 memberhub://auth をログイン画面に留める。照合はログイン処理側で行う。 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    if (initial && !path) return '/';
    const value = path.startsWith('memberhub:') ? path : `memberhub://${path.replace(/^\/+/, '')}`;
    const url = new URL(value);
    if (url.protocol === 'memberhub:' && (url.hostname === 'auth' || url.pathname === '/auth')) return '/';
    return path;
  } catch {
    return path || '/';
  }
}
