import * as SecureStore from 'expo-secure-store';

const maxHistory = 30;
const maxFavorites = 40;
const kinds = ['history', 'favorites'] as const;

function storageKey(userId: string, kind: 'history' | 'favorites') {
  // 通常の会員IDは既存キーを維持。記号を含むIDでは文字を置換せず、
  // 別アカウントのキーと一致しない専用領域にする。旧仕様で衝突しうる記録は取り込まない。
  if (/^[A-Za-z0-9._-]+$/.test(userId)) return `member-hub-${kind}-${userId}`;
  return `member-hub-v2-${kind}-${Array.from(userId).map((char) => char.codePointAt(0)?.toString(16)).join('.')}`;
}

async function readIds(key: string) {
  const stored = await SecureStore.getItemAsync(key);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored) as unknown;
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

async function writeIds(key: string, ids: string[]) {
  await SecureStore.setItemAsync(key, JSON.stringify(ids));
}

export async function getRequestPreferences(userId: string) {
  const [viewedIds, favoriteIds] = await Promise.all([
    readIds(storageKey(userId, 'history')),
    readIds(storageKey(userId, 'favorites')),
  ]);
  return { viewedIds, favoriteIds };
}

export async function recordViewedRequest(userId: string, requestId: string) {
  const key = storageKey(userId, 'history');
  const current = await readIds(key);
  const next = [requestId, ...current.filter((id) => id !== requestId)].slice(0, maxHistory);
  await writeIds(key, next);
  return next;
}

export async function toggleFavoriteRequest(userId: string, requestId: string) {
  const key = storageKey(userId, 'favorites');
  const current = await readIds(key);
  const next = current.includes(requestId)
    ? current.filter((id) => id !== requestId)
    : [requestId, ...current].slice(0, maxFavorites);
  await writeIds(key, next);
  return next;
}

export async function clearDevicePreferences(userId: string) {
  await Promise.all(kinds.map((kind) => SecureStore.deleteItemAsync(storageKey(userId, kind))));
}
