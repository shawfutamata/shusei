import { apiBaseUrl, getSessionToken } from './api';
import { clearDevicePreferences, getRequestPreferences, recordViewedRequest, toggleFavoriteRequest } from './request-preferences';

export type PreferenceState = { available: boolean; enabled: boolean; revision: number; viewedIds: string[]; favoriteIds: string[] };
type LiveEdit = { action: 'view'; requestId: string } | { action: 'favorite'; requestId: string; saved: boolean };
class StalePreferenceState extends Error {}

async function endpoint(ownerId: string, input?: Record<string, unknown>): Promise<PreferenceState> {
  const token = await getSessionToken();
  if (!token) throw new Error('アプリからログインし直してください。');
  const response = await fetch(`${apiBaseUrl}/api/mobile/request-preferences${input ? '' : `?owner=${encodeURIComponent(ownerId)}`}`, {
    method: input ? 'POST' : 'GET',
    headers: { accept: 'application/json', authorization: `Bearer ${token}`, ...(input ? { 'content-type': 'application/json' } : {}) },
    body: input ? JSON.stringify({ ...input, ownerId }) : undefined,
  });
  // 旧サーバーでは同期は使えない。端末保存を維持するが、自動取り込みはしない。
  if (!input && response.status === 404) return { available: false, enabled: false, revision: 0, viewedIds: [], favoriteIds: [] };
  const data = await response.json() as PreferenceState & { error?: string };
  if (response.status === 409) throw new StalePreferenceState(data.error);
  if (!response.ok) throw new Error(data.error || '同期状態を確認できませんでした。');
  return data;
}

export async function loadPreferenceState(ownerId: string): Promise<PreferenceState> {
  const state = await endpoint(ownerId);
  // 有効な間はサーバーが正本。エラー時や起動時に古い端末キャッシュを送ったり、表示したりしない。
  if (state.enabled) {
    await clearDevicePreferences(ownerId).catch(() => undefined);
    return state;
  }
  return { ...state, ...await getRequestPreferences(ownerId) };
}

export async function changePreferenceSync(ownerId: string, state: PreferenceState, enabled: boolean) {
  if (!enabled) {
    // 同期停止時は従来の端末控えも破棄する。管理画面で消した過去の記録が端末表示に戻らない。
    await clearDevicePreferences(ownerId);
    return endpoint(ownerId, { action: 'disable', revision: state.revision });
  }
  const legacy = state.revision === 0 ? await getRequestPreferences(ownerId) : { viewedIds: [], favoriteIds: [] };
  const next = await endpoint(ownerId, { action: 'enable', revision: state.revision, ...legacy });
  await clearDevicePreferences(ownerId).catch(() => undefined);
  return next;
}

export async function editPreference(ownerId: string, state: PreferenceState, edit: LiveEdit): Promise<PreferenceState> {
  if (!state.enabled) {
    // 他端末で同期が有効になっていないかは、アクション前にも確認してから端末を書き換える。
    const fresh = await loadPreferenceState(ownerId);
    if (fresh.enabled) return fresh;
    if (edit.action === 'view') return { ...fresh, viewedIds: await recordViewedRequest(ownerId, edit.requestId) };
    return { ...fresh, favoriteIds: await toggleFavoriteRequest(ownerId, edit.requestId) };
  }
  if (!state.available) return state;
  try {
    return await endpoint(ownerId, { ...edit, revision: state.revision });
  } catch (error) {
    // 古い画面の操作を勝手に再試行すると、運営の削除を打ち消してしまう。
    if (error instanceof StalePreferenceState) return loadPreferenceState(ownerId);
    throw error;
  }
}
