type SignOutActions = {
  unregisterPush: () => Promise<unknown>;
  revokeSession: () => Promise<unknown>;
  clearToken: () => Promise<unknown>;
  finish: () => void;
};

/** ログアウトを一度だけ進め、端末の資格情報が残ったまま成功扱いにしない。 */
export function createSignOut(actions: SignOutActions) {
  let pending: Promise<void> | null = null;
  return () => {
    if (!pending) {
      pending = (async () => {
        // 通知解除とサーバー側の失効には、端末からトークンを消す前の認証が必要。
        try { await actions.unregisterPush(); } catch { /* オフラインでも端末側ではログアウトする。 */ }
        try { await actions.revokeSession(); } catch { /* 同上。 */ }
        try {
          await actions.clearToken();
        } catch {
          throw new Error('端末のログイン情報を削除できませんでした。もう一度お試しください。');
        }
        actions.finish();
      })().finally(() => { pending = null; });
    }
    return pending;
  };
}


// The local token is not proof of authentication. Retain it on a temporary failure
// but expose no member content until the server confirms it again.
export class SessionHttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.name = 'SessionHttpError'; this.status=status; }
}
export async function restoreSavedSession<T>(actions: {
  getToken: () => Promise<string | null>;
  verify: () => Promise<T>;
  clear: () => Promise<unknown>;
}): Promise<{ state: 'anonymous' } | { state: 'retry' } | { state: 'ready'; value: T }> {
  let token: string | null = null;
  try {
    token = await actions.getToken();
    if (!token) return { state: 'anonymous' };
    const value = await actions.verify();
    if (await actions.getToken() !== token) return { state: 'retry' };
    return { state: 'ready', value };
  } catch (error) {
    if (error instanceof SessionHttpError && error.status === 401) {
      try { if (!token || await actions.getToken() !== token) return { state: 'retry' }; await actions.clear(); return { state: 'anonymous' }; } catch { /* explicit retry instead of discarding a failed clear */ }
    }
    return { state: 'retry' };
  }
}
