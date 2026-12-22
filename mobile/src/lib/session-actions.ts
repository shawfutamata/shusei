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
