import { env } from 'cloudflare:workers';

export const preferenceLimit = { viewedIds: 30, favoriteIds: 40 } as const;
type List = keyof typeof preferenceLimit;
type Lists = Record<List, string[]>;
type Row = { enabled: number; revision: number; viewedIds: string; favoriteIds: string; firstEnabledAt: string };
const blank = (): Lists => ({ viewedIds: [], favoriteIds: [] });
export type PreferenceSnapshot = Lists & { available: boolean; enabled: boolean; revision: number };
export class PreferenceError extends Error {
  constructor(message: string, readonly status: number = 400) { super(message); }
}

const queryRow = 'SELECT enabled, revision, viewed_ids AS viewedIds, favorite_ids AS favoriteIds, first_enabled_at AS firstEnabledAt FROM member_request_preferences WHERE member_id=?';
const flagOn = () => env.REQUEST_PREFERENCES_SYNC_ENABLED === '1';
export async function preferencesInstalled() {
  return !!await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_request_preferences'").first();
}

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(id);
}

function parseLists(input: Record<string, unknown>): Lists {
  const result = blank();
  for (const list of Object.keys(preferenceLimit) as List[]) {
    const ids = input[list];
    if (!Array.isArray(ids) || ids.length > preferenceLimit[list] || !ids.every(validId)) {
      throw new PreferenceError('案件の一覧が正しくありません。');
    }
    result[list] = Array.from(new Set(ids));
  }
  return result;
}

// 掲示板と同じ見本除外。削除済み・存在しない案件を再登録させない。
async function requestTitles(ids: string[]) {
  const out = new Map<string, string>();
  const unique = [...new Set(ids)];
  if (!unique.length) return out;
  const samples = import.meta.env.DEV ? '' : "AND m.email NOT LIKE '%@example.jp' AND m.email NOT LIKE '%@example.com'";
  const data = await env.DB.prepare(`SELECT r.id, r.title FROM requests r JOIN members m ON m.id=r.author_id
    WHERE r.id IN (${unique.map(() => '?').join(',')}) ${samples}`).bind(...unique).all<{ id: string; title: string }>();
  for (const row of data.results) out.set(row.id, row.title);
  return out;
}

function listsOf(row: Row | null): Lists {
  return row?.enabled ? parseLists({ viewedIds: JSON.parse(row.viewedIds), favoriteIds: JSON.parse(row.favoriteIds) }) : blank();
}

async function currentState(memberId: string) {
  const installed = await preferencesInstalled();
  const row = installed ? await env.DB.prepare(queryRow).bind(memberId).first<Row>() : null;
  return { row, installed, available: installed && flagOn() };
}

async function snapshot(state: Awaited<ReturnType<typeof currentState>>) {
  const { row, available } = state;
  const raw = available ? listsOf(row) : blank();
  const titles = await requestTitles([...raw.viewedIds, ...raw.favoriteIds]);
  return {
    preferences: { available, enabled: row?.enabled === 1, revision: row?.revision ?? 0,
      viewedIds: raw.viewedIds.filter((id) => titles.has(id)), favoriteIds: raw.favoriteIds.filter((id) => titles.has(id)) },
    titles: Object.fromEntries(titles),
    firstEnabledAt: row?.enabled && available ? row.firstEnabledAt : null,
  };
}

export async function readPreferences(memberId: string) {
  return snapshot(await currentState(memberId));
}

async function put(memberId: string, revision: number, enabled: boolean, lists: Lists) {
  const view = JSON.stringify(lists.viewedIds), fav = JSON.stringify(lists.favoriteIds);
  const now = new Date().toISOString();
  const query = revision === 0
    ? env.DB.prepare(`INSERT INTO member_request_preferences (member_id,enabled,revision,viewed_ids,favorite_ids,first_enabled_at,updated_at)
          VALUES (?, ?, 1, ?, ?, ?, ?) ON CONFLICT(member_id) DO NOTHING`).bind(memberId, Number(enabled), view, fav, now, now)
    : env.DB.prepare(`UPDATE member_request_preferences SET enabled=?,revision=revision+1,viewed_ids=?,favorite_ids=?,updated_at=?
          WHERE member_id=? AND revision=?`).bind(Number(enabled), view, fav, now, memberId, revision);
  if ((await query.run()).meta.changes !== 1) stale();
  return readPreferences(memberId);
}

function stale(): never {
  throw new PreferenceError('別の操作で更新されました。一覧を読み直してください。', 409);
}

export async function changeMemberPreferences(memberId: string, input: Record<string, unknown>) {
  const state = await currentState(memberId);
  const version = state.row?.revision ?? 0;
  if (version !== input.revision) stale();
  if (input.action === 'disable') {
    // 全体停止中でも本人の同意取り消しを拒まない。
    return state.row?.enabled ? put(memberId, version, false, blank()) : snapshot(state);
  }
  if (!state.available) throw new PreferenceError('案件の同期は現在利用できません。', 409);
  if (input.action === 'enable') {
    if (state.row?.enabled) return snapshot(state);
    // 初回だけ。同期を解除・再開しても、端末の古い一覧を書き戻さない。
    const submitted = state.row === null ? parseLists(input) : blank();
    const known = await requestTitles([...submitted.viewedIds, ...submitted.favoriteIds]);
    return put(memberId, version, true, {
      viewedIds: submitted.viewedIds.filter((id) => known.has(id)),
      favoriteIds: submitted.favoriteIds.filter((id) => known.has(id)),
    });
  }
  if (!state.row?.enabled) throw new PreferenceError('同期するには本人の同意が必要です。', 409);
  const current = (await snapshot(state)).preferences;
  const id = input.requestId;
  if (!validId(id)) throw new PreferenceError('案件を指定してください。');
  const kept: Lists = { viewedIds: current.viewedIds, favoriteIds: current.favoriteIds };
  if (input.action === 'view' || (input.action === 'favorite' && input.saved === true)) {
    if (!(await requestTitles([id])).has(id)) throw new PreferenceError('この案件は登録できません。', 404);
    const list = input.action === 'view' ? 'viewedIds' : 'favoriteIds';
    kept[list] = [id, ...kept[list].filter((value) => value !== id)].slice(0, preferenceLimit[list]);
  } else if (input.action === 'favorite' && input.saved === false) {
    kept.favoriteIds = kept.favoriteIds.filter((value) => value !== id);
  } else throw new PreferenceError('その操作はできません。');
  return put(memberId, version, true, kept);
}

export async function changeAdminPreferences(memberId: string, input: Record<string, unknown>, remove: boolean) {
  const state = await currentState(memberId);
  if (!state.available || !state.row?.enabled) throw new PreferenceError('同期に同意した会員の記録のみ変更できます。', 409);
  const revision = state.row.revision;
  if (revision !== input.revision) stale();
  const current = (await snapshot(state)).preferences;
  let lists: Lists;
  if (remove) {
    if (input.confirm !== true || !validId(input.requestId) || (input.list !== 'viewedIds' && input.list !== 'favoriteIds')) throw new PreferenceError('削除する記録と確認が必要です。');
    if (!current[input.list].includes(input.requestId)) stale();
    lists = { viewedIds: current.viewedIds, favoriteIds: current.favoriteIds };
    lists[input.list] = lists[input.list].filter((id) => id !== input.requestId);
  } else {
    const target = input.requestId;
    const replacement = input.replacementId;
    const list = input.list;
    if (!validId(target) || !validId(replacement) || (list !== 'viewedIds' && list !== 'favoriteIds')) throw new PreferenceError('変更する案件と変更先を指定してください。');
    if (!current[list].includes(target)) stale();
    if (target === replacement || current[list].includes(replacement)) throw new PreferenceError('その案件はすでに登録済みです。');
    if (!(await requestTitles([replacement])).has(replacement)) throw new PreferenceError('変更先の案件を確認してください。');
    lists = { viewedIds: current.viewedIds, favoriteIds: current.favoriteIds };
    lists[list] = lists[list].map((id) => id === target ? replacement : id);
  }
  return put(memberId, revision, true, lists);
}
