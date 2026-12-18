import { env } from 'cloudflare:workers';

export const ADMIN_MEDIA_SCHEMA = `CREATE TABLE IF NOT EXISTS admin_media_refs (
  record_id TEXT NOT NULL, slot_group TEXT NOT NULL, version INTEGER NOT NULL, keys_json TEXT NOT NULL,
  PRIMARY KEY (record_id, slot_group)
)`;

export const ADMIN_MEDIA_CLEANUP_SCHEMA = `CREATE TABLE IF NOT EXISTS admin_media_cleanup (
  object_key TEXT PRIMARY KEY, failed_at TEXT NOT NULL
)`;

type SlotGroup = 'request-photos' | 'request-video' | 'ad-image';
export type PhotoKeys = { full: string; thumb: string };

export function legacyPhotoKeys(id: string, count: number): PhotoKeys[] {
  return Array.from({ length: Math.max(1, Math.min(count || 1, 16)) }, (_, i) => ({
    full: `request-images/${id}${i ? `/${i}` : ''}`,
    thumb: `request-thumbs/${id}${i ? `/${i}` : ''}`,
  }));
}

export function newMediaVersion(previous: number) {
  // 既存の時刻版とは別範囲で、同時保存の衝突を避ける。
  const [a, b] = crypto.getRandomValues(new Uint32Array(2));
  const version = (0x10_0000 | (a & 0xf_ffff)) * 2 ** 32 + b;
  return version === previous ? version - 1 : version;
}

export function refWrite(id: string, group: SlotGroup, version: number, keys: PhotoKeys[] | string) {
  const [table, col] = group === 'ad-image' ? ['ad_slots', 'image_version'] : group === 'request-video' ? ['requests', 'video_version'] : ['requests', 'image_version'];
  // 版の更新が勝った場合にだけ参照を切り替える。これと版の更新は同じ D1 batch に入れる。
  return env.DB.prepare(`INSERT INTO admin_media_refs (record_id, slot_group, version, keys_json)
     SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM ${table} WHERE id = ?1 AND ${col} = ?3)
     ON CONFLICT(record_id, slot_group) DO UPDATE SET version = excluded.version, keys_json = excluded.keys_json`)
    .bind(id, group, version, JSON.stringify(keys));
}

async function readRef(id: string, group: SlotGroup, version: number): Promise<unknown> {
  try {
    const row = await env.DB.prepare('SELECT keys_json AS value FROM admin_media_refs WHERE record_id = ? AND slot_group = ? AND version = ?')
      .bind(id, group, version).first<{ value: string }>();
    return row ? JSON.parse(row.value) as unknown : undefined;
  } catch (error) {
    // 旧版を読む場合も、ここで初期化しない。DBが停止中なら既存画像へ黙って戻さない。
    if (error instanceof Error && /no such table: admin_media_refs/i.test(error.message)) return undefined;
    throw error;
  }
}

function isPhotoRef(ref: unknown): ref is PhotoKeys {
  if (!ref || typeof ref !== 'object') return false;
  const { full, thumb } = ref as Partial<PhotoKeys>;
  return typeof full === 'string' && typeof thumb === 'string';
}

export async function requestPhotoKeys(id: string, version: number, count: number): Promise<PhotoKeys[]> {
  if (!version) return [];
  const ref = await readRef(id, 'request-photos', version);
  return Array.isArray(ref) && ref.every(isPhotoRef) ? ref : legacyPhotoKeys(id, count);
}

export async function requestVideoObjectKey(id: string, version: number) {
  if (!version) return '';
  const ref = await readRef(id, 'request-video', version);
  return typeof ref === 'string' ? ref : `request-videos/${id}`;
}

export async function adImageObjectKey(id: string, version: number) {
  if (!version) return '';
  const ref = await readRef(id, 'ad-image', version);
  return typeof ref === 'string' ? ref : `ad-images/${id}`;
}

export async function requestMediaObjectKeys(request: { id: string; imageVersion: number; imageCount: number; videoVersion: number }) {
  const { id, imageVersion, imageCount, videoVersion } = request;
  const photos = await requestPhotoKeys(id, imageVersion, imageCount);
  return [
    await requestVideoObjectKey(id, videoVersion), `request-videos/${id}`,
    ...[...photos, ...legacyPhotoKeys(id, imageCount)].flatMap((p) => [p.full, p.thumb]),
  ];
}

export async function mediaRefsInstalled() {
  const result = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'admin_media_refs'").first();
  return Boolean(result);
}

export async function deleteMediaRefs(id: string, kind: 'request' | 'ad') {
  const group = kind === 'request' ? "IN ('request-photos','request-video')" : "= 'ad-image'";
  const parent = kind === 'request' ? 'requests' : 'ad_slots';
  return await mediaRefsInstalled()
    ? [env.DB.prepare(`DELETE FROM admin_media_refs WHERE record_id = ?1 AND slot_group ${group} AND NOT EXISTS (SELECT 1 FROM ${parent} WHERE id = ?1)`).bind(id)] : [];
}

/** R2 は D1 と同じトランザクションにできない。失敗を消さず件数だけ返す。 */
export async function removeMediaObjects(keys: string[]) {
  const unique = [...new Set(keys.filter(Boolean))];
  const rejected = await Promise.allSettled(unique.map(async (key) => {
    try { await env.AVATARS.delete(key); }
    catch { await env.AVATARS.delete(key); }
  }));
  const failed = unique.filter((_, index) => rejected[index]?.status === 'rejected');
  if (failed.length) {
    // 失敗した実体は非公開の運用台帳へ控える。URLやキーを管理画面に戻さない。
    try {
      await env.DB.prepare(`INSERT INTO admin_media_cleanup (object_key, failed_at)
        SELECT value, ? FROM json_each(?) WHERE 1
        ON CONFLICT(object_key) DO UPDATE SET failed_at = excluded.failed_at`)
        .bind(new Date().toISOString(), JSON.stringify(failed)).run();
    } catch {
      console.error('admin media cleanup queue unavailable', { remaining: failed.length });
    }
    console.error('admin media cleanup incomplete', { remaining: failed.length });
  }
  return failed.length;
}
