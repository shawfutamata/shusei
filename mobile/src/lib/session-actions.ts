type SignOutActions = {
  unregisterPush: () => Promise<unknown>;
  revokeSession: () => Promise<unknown>;
  clearToken: () => Promise<unknown>;
  finish: () => void;
};

export function createSignOut(actions: SignOutActions) {
  let pending: Promise<void> | null = null;
  return () => {
    if (!pending) pending = (async () => {
      // 通知解除とサーバー側の失効には、端末からトークンを消す前の認証が必要。
      try { await actions.unregisterPush(); } catch { /* オフラインでも端末側ではログアウトする。 */ }
      try { await actions.revokeSession(); } catch { /* 同上。 */ }
      try {
        await actions.clearToken();
      } catch {
        // 保存済みトークンが残ったのに、ログアウト済みとは表示しない。
        throw new Error('端末のログイン情報を削除できませんでした。もう一度お試しください。');
      }
      actions.finish();
    })().finally(() => { pending = null; });
    return pending;
  };
}
