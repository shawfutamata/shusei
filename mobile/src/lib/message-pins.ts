// 会話の固定はこの端末内の会員別設定。既存の通知やサーバー上の会話を更新しない。
export function messagePinStorageKey(memberId: string) {
  if (/^[A-Za-z0-9._-]+$/.test(memberId)) return `member-hub-message-pins-${memberId}`;
  // 記号を単純に置換すると他の会員IDと衝突するので、個別にエンコードする。
  return `member-hub-message-pins2-${Array.from(memberId, (char) => char.codePointAt(0)!.toString(16)).join('.')}`;
}

export function readMessagePins(raw: string | null) {
  if (!raw) return [];
  try {
    const stored: unknown = JSON.parse(raw);
    if (!Array.isArray(stored)) return [];
    return [...new Set(stored.filter((key): key is string => typeof key === 'string' && key.length > 0))];
  } catch { return []; }
}

export function toggleMessagePin(keys: readonly string[], key: string) {
  return keys.includes(key) ? keys.filter((item) => item !== key) : [key, ...keys];
}

export function orderMessageThreads<T extends { key: string }>(threads: readonly T[], keys: readonly string[]) {
  const byKey = new Map(threads.map((thread) => [thread.key, thread]));
  const pins = new Set(keys);
  return [...keys.flatMap((key) => byKey.has(key) ? [byKey.get(key)!] : []), ...threads.filter((thread) => !pins.has(thread.key))];
}
