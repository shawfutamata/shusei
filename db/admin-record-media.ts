import { env } from 'cloudflare:workers';
import { MESSAGE_IMAGE_DAYS } from '@/app/message-options';
import { VIDEO_MAX_BYTES } from '@/app/compress-video';
import { adImageObjectKey, mediaCleanupIntent, mediaRefsInstalled, newMediaVersion, refWrite, removeMediaObjects, requestPhotoKeys, requestVideoObjectKey } from './admin-media-storage';

export const ADMIN_MEDIA_KINDS = ['members', 'requests', 'ad-slots', 'business-cards', 'introduction-messages', 'ad-introduction-messages', 'direct-messages'] as const;
type MediaKind = typeof ADMIN_MEDIA_KINDS[number];
type MediaSlot = {
  id: string; title: string; type: 'image' | 'video'; key: string; thumbKey?: string; version: number; expired?: boolean;
};
const messageTables = {
  'introduction-messages': 'introduction_messages',
  'ad-introduction-messages': 'ad_introduction_messages',
  'direct-messages': 'direct_messages',
} as const;
type MediaRecord = { slots: MediaSlot[]; photos?: { full: string; thumb: string }[]; ownerId: string };

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
const notFound = () => new AdminMediaError('対象の添付が見つかりませんでした。', 404);
export class AdminMediaError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function mediaKind(raw: string): MediaKind {
  if (!ADMIN_MEDIA_KINDS.includes(raw as MediaKind)) throw notFound();
  return raw as MediaKind;
}

async function record(kind: MediaKind, id: string): Promise<MediaRecord> {
  if (kind === 'requests') {
    const row = await env.DB.prepare('SELECT author_id AS owner, image_version AS iv, image_count AS n, video_version AS vv FROM requests WHERE id = ?')
      .bind(id).first<{ owner: string; iv: number; n: number; vv: number }>();
    if (!row) throw notFound();
    const photos = await requestPhotoKeys(id, row.iv, row.n);
    const video = await requestVideoObjectKey(id, row.vv);
    const slots: MediaSlot[] = photos.map(({ full, thumb }, i) => ({
      id: `photo-${i + 1}`, title: `投稿写真 ${i + 1}`, key: full, thumbKey: thumb, type: 'image', version: row.iv,
    }));
    if (video) slots.push({ id: 'video', title: '投稿動画', key: video, type: 'video', version: row.vv });
    return { slots, photos, ownerId: row.owner };
  }
  if (kind === 'ad-slots') {
    const row = await env.DB.prepare('SELECT member_id AS owner, image_version AS version FROM ad_slots WHERE id = ?')
      .bind(id).first<{ owner: string; version: number }>();
    if (!row) throw notFound();
    const key = await adImageObjectKey(id, row.version);
    return { slots: key ? [{ id: 'image', title: '広告画像', key, type: 'image', version: row.version }] : [], ownerId: row.owner };
  }
  if (kind === 'members' || kind === 'business-cards') {
    const isCard = kind === 'business-cards';
    const row = await env.DB.prepare(isCard
      ? 'SELECT owner_id AS owner, image_key AS key, image_version AS version FROM business_cards WHERE id = ?'
      : 'SELECT id AS owner, avatar_key AS key, avatar_version AS version FROM members WHERE id = ?')
      .bind(id).first<{ owner: string; key: string; version: number }>();
    if (!row) throw notFound();
    return { slots: row.key ? [{ id: 'image', title: isCard ? '名刺画像' : 'プロフィール写真', key: row.key, type: 'image', version: row.version }] : [], ownerId: row.owner };
  }
  const row = await env.DB.prepare(`SELECT sender_id AS owner, image_key AS key, created_at AS createdAt FROM ${messageTables[kind]} WHERE id = ?`)
    .bind(id).first<{ owner: string; key: string; createdAt: string }>();
  if (!row) throw notFound();
  const created = Date.parse(row.createdAt);
  const expired = !Number.isFinite(created) || Date.now() - created > MESSAGE_IMAGE_DAYS * 86_400_000;
  return { slots: row.key ? [{ id: 'image', title: 'メッセージの添付画像', key: row.key, type: 'image', version: 0, expired }] : [], ownerId: row.owner };
}

async function revision(slot: MediaSlot) {
  const value = new TextEncoder().encode(JSON.stringify([slot.id, slot.version, slot.key, slot.thumbKey]));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', value))].map((n) => n.toString(16).padStart(2, '0')).join('');
}

export async function listAdminMedia(kind: MediaKind, id: string) {
  const found = await record(kind, id);
  const slots = await Promise.all(found.slots.map(async (slot) => ({
    id: slot.id, title: slot.title, type: slot.type, expired: Boolean(slot.expired),
    revision: await revision(slot),
  })));
  return { slots };
}

export const mediaHeaders = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; sandbox",
};

export async function readAdminMedia(kind: MediaKind, id: string, slotId: string, range: string | null) {
  const slot = (await record(kind, id)).slots.find((x) => x.id === slotId);
  if (!slot || slot.expired) throw notFound();
  const metadata = await env.AVATARS.head(slot.key);
  const contentType = metadata?.httpMetadata?.contentType;
  const types = slot.type === 'video' ? videoTypes : imageTypes;
  if (!metadata || !contentType || !types.includes(contentType)) throw notFound();
  const headers = new Headers({ ...mediaHeaders, 'content-type': contentType });
  let start = 0, end = metadata.size - 1;
  if (slot.type === 'video') headers.set('accept-ranges', 'bytes');
  if (range && slot.type === 'video') {
    const match = range.match(/^bytes=(\d{0,16})-(\d{0,16})$/);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, metadata.size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(Number(match[2]), metadata.size - 1) : metadata.size - 1;
    } else {
      start = metadata.size;
    }
    if (start >= metadata.size || end < start) {
      headers.set('content-range', `bytes */${metadata.size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('content-range', `bytes ${start}-${end}/${metadata.size}`);
  }
  const length = end - start + 1;
  const partial = Boolean(range && slot.type === 'video');
  const object = partial ? await env.AVATARS.get(slot.key, { range: { offset: start, length } }) : await env.AVATARS.get(slot.key);
  if (!object) throw notFound();
  headers.set('content-length', String(length));
  return new Response(object.body, { status: partial ? 206 : 200, headers });
}

type Upload = { bytes: ArrayBuffer; mime: string };
async function checkedFile(file: FormDataEntryValue | null, type: MediaSlot['type'], max: number): Promise<Upload> {
  if (!(file instanceof File) || !file.size || file.size > max) {
    throw new AdminMediaError(`ファイルを選んでください。上限は ${(max / 1_000_000).toFixed(1)} MB です。`);
  }
  const types = type === 'video' ? videoTypes : imageTypes;
  if (!types.includes(file.type)) throw new AdminMediaError(type === 'video' ? '動画は MP4・WebM・MOV 対応です。' : '画像は JPEG・PNG・WebP 対応です。');
  const bytes = await file.arrayBuffer();
  const a = new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength));
  const eq = (seq: number[], offset = 0) => seq.every((n, i) => a[i + offset] === n);
  const valid = file.type === 'image/jpeg' ? eq([0xff, 0xd8, 0xff])
    : file.type === 'image/png' ? eq([137, 80, 78, 71, 13, 10, 26, 10])
    : file.type === 'image/webp' ? eq([82, 73, 70, 70]) && eq([87, 69, 66, 80], 8)
    : file.type === 'video/webm' ? eq([0x1a, 0x45, 0xdf, 0xa3])
    : eq([102, 116, 121, 112], 4);
  if (!valid) throw new AdminMediaError('ファイルの種類を確認してください。');
  return { bytes, mime: file.type };
}

export async function mutateAdminMedia(kind: MediaKind, id: string, slotId: string, expected: string, form?: FormData) {
  if (!await mediaRefsInstalled()) throw new AdminMediaError('添付を変更するための準備ができていません。運用担当に確認してください。', 503);
  const found = await record(kind, id);
  const index = found.slots.findIndex((x) => x.id === slotId);
  const slot = found.slots[index];
  if (!slot || !expected || expected !== await revision(slot)) throw new AdminMediaError('別の変更が入りました。詳細を開き直してください。', 409);
  if (form && slot.expired) throw new AdminMediaError('保存期限切れの画像は差し替えできません。');

  const uuid = crypto.randomUUID();
  const newVersion = form || slot.thumbKey ? newMediaVersion(slot.version) : 0;
  const staged = new Map<string, Upload>();
  const old = slot.thumbKey ? [slot.key, slot.thumbKey] : [slot.key];
  let newKey = '', mime = '';
  if (form) {
    const max = slot.type === 'video' ? VIDEO_MAX_BYTES : slot.thumbKey ? 2 * 1024 * 1024 : 1_500_000;
    const uploaded = await checkedFile(form.get('file'), slot.type, max);
    mime = uploaded.mime;
    const namespace = kind === 'members' ? 'member-photos' : kind === 'requests' ? (slot.thumbKey ? 'request-images' : 'request-videos')
      : kind === 'ad-slots' ? 'ad-images' : kind === 'business-cards' ? 'business-card-images' : 'message-images';
    newKey = `${namespace}/${id}/admin-${uuid}`;
    staged.set(newKey, uploaded);
    if (slot.thumbKey) staged.set(`request-thumbs/${id}/admin-${uuid}`, await checkedFile(form.get('thumbnail'), 'image', 400 * 1024));
  }

  const versionColumn = kind === 'requests' ? (slot.thumbKey ? 'image_version' : 'video_version')
    : kind === 'members' ? 'avatar_version' : kind === 'business-cards' || kind === 'ad-slots' ? 'image_version' : '';
  const refColumn = kind === 'members' ? 'avatar_key' : (kind === 'business-cards' || kind in messageTables) ? 'image_key' : '';
  const sourceTable = kind === 'requests' ? 'requests' : kind === 'ad-slots' ? 'ad_slots' : kind === 'members' ? 'members'
    : kind === 'business-cards' ? 'business_cards' : messageTables[kind];
  const cleanupIntent = await mediaCleanupIntent(old, {
    sql: `SELECT 1 FROM ${sourceTable} WHERE id = ?${versionColumn ? ` AND ${versionColumn} = ?` : ''}${refColumn ? ` AND ${refColumn} = ?` : ''}`,
    args: [id, ...(versionColumn ? [slot.version] : []), ...(refColumn ? [slot.key] : [])],
  });
  let statements: D1PreparedStatement[];
  if (kind === 'requests' && slot.thumbKey) {
    const photos = [...(found.photos ?? [])];
    if (form) photos[index] = { full: newKey, thumb: `request-thumbs/${id}/admin-${uuid}` };
    else photos.splice(index, 1);
    statements = [
      env.DB.prepare('UPDATE requests SET image_version = ?, image_count = ? WHERE id = ? AND image_version = ?')
        .bind(photos.length ? newVersion : 0, photos.length, id, slot.version),
      ...(photos.length ? [refWrite(id, 'request-photos', newVersion, photos)] : [
        env.DB.prepare("DELETE FROM admin_media_refs WHERE record_id = ?1 AND slot_group = 'request-photos' AND version = ?2 AND EXISTS (SELECT 1 FROM requests WHERE id = ?1 AND image_version = 0)").bind(id, slot.version),
      ]),
    ];
  } else if (kind === 'requests' || kind === 'ad-slots') {
    const isAd = kind === 'ad-slots';
    const group = isAd ? 'ad-image' : 'request-video';
    const table = isAd ? 'ad_slots' : 'requests';
    const field = isAd ? 'image_version' : 'video_version';
    const update = isAd
      ? env.DB.prepare(`UPDATE ${table} SET ${field} = ? WHERE id = ? AND ${field} = ?`).bind(newVersion, id, slot.version)
      : env.DB.prepare('UPDATE requests SET video_version = ?, video_type = ? WHERE id = ? AND video_version = ?').bind(newVersion, mime, id, slot.version);
    statements = [update, ...(form ? [refWrite(id, group, newVersion, newKey)] : [
      env.DB.prepare(`DELETE FROM admin_media_refs WHERE record_id = ?1 AND slot_group = ?2 AND version = ?3 AND EXISTS (SELECT 1 FROM ${table} WHERE id = ?1 AND ${field} = 0)`).bind(id, group, slot.version),
    ])];
  } else if (kind === 'members') {
    statements = [env.DB.prepare('UPDATE members SET avatar_key = ?, avatar_version = ? WHERE id = ? AND avatar_key = ? AND avatar_version = ?')
      .bind(newKey, newVersion, id, slot.key, slot.version)];
  } else if (kind === 'business-cards') {
    statements = [env.DB.prepare('UPDATE business_cards SET image_key = ?, image_content_type = ?, image_version = ?, updated_at = ? WHERE id = ? AND image_key = ? AND image_version = ?')
      .bind(newKey, mime, newVersion, new Date().toISOString(), id, slot.key, slot.version)];
  } else {
    statements = [env.DB.prepare(`UPDATE ${messageTables[kind]} SET image_key = ? WHERE id = ? AND image_key = ?`).bind(newKey, id, slot.key)];
  }

  // 新しい世代を置き切ってから参照を切り替える。失敗時は旧世代を触らない。
  try {
    for (const [key, upload] of staged) {
      await env.AVATARS.put(key, upload.bytes, { httpMetadata: { contentType: upload.mime }, customMetadata: { ownerId: found.ownerId } });
    }
  } catch (error) {
    await removeMediaObjects([...staged.keys()]);
    throw error;
  }
  let changed: number;
  try {
    const results = await env.DB.batch(cleanupIntent ? [cleanupIntent.statement, ...statements] : statements);
    changed = results[cleanupIntent ? 1 : 0]?.meta.changes ?? 0;
  } catch (error) {
    // 応答のみが途切れた場合、D1がコミット済みかもしれない。新しい画像を
    // 片付けるのは、現在の参照から外れていることを確認できた場合だけ。
    if (staged.size) {
      const current = await record(kind, id).catch(() => null);
      if (current && !current.slots.some((item) => staged.has(item.key))) await removeMediaObjects([...staged.keys()]);
      else console.error('admin media result unconfirmed');
    }
    throw error;
  }
  if (!changed) {
    await removeMediaObjects([...staged.keys()]);
    throw new AdminMediaError('別の変更が入りました。詳細を開き直してください。', 409);
  }
  // 参照が外れた後にのみ古い実体を消す。R2 と D1 は別のため部分成功も返す。
  const cleanupPending = await removeMediaObjects(old, cleanupIntent?.id);
  return { ok: true, cleanupPending };
}
