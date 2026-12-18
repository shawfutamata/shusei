// 管理画面の台帳。getAdmin() を通ったAPIからだけ呼ぶ。
// 秘密の列は SELECT しない。無効化で消すときも、値をレスポンスに載せない。
import { env } from 'cloudflare:workers';
import { columnIsSecret, columnLabels, recordKind, recordKinds, type RecordKind } from './admin-record-catalog';
import { adminDeleteAd, adminDeleteRequest } from './admin';
import { ensureDatabase } from './data';
import { ensureMeetings } from './meetings';

export class RecordError extends Error {}

export type RecordActor = { userId: string; email: string };

type Column = { name: string; type: string; pk: number };

const LONG = new Set(['body', 'description', 'details', 'fit_reason', 'message_text', 'company_pr', 'memo', 'note', 'answer', 'profile', 'candidates', 'result', 'matches', 'schedule', 'ocr_text', 'preparations', 'industry_tags', 'industries_json', 'notify_industries', 'recommendation_keywords', 'source']);
const BOOL = new Set(['mail_on_message', 'mail_on_request', 'mail_on_offer', 'mail_on_newsletter', 'notify_message', 'notify_offer', 'consent_confirmed', 'is_important', 'is_favorite', 'friend', 'enabled', 'present', 'analyzed', 'shared', 'walk_in', 'closed', 'email_from_line', 'name_from_line', 'email_notice_consent', 'mail_consent', 'notified']);
const SEARCH = ['title', 'display_name', 'email', 'company', 'body', 'description', 'details', 'fit_reason', 'message_text', 'person_name', 'subject', 'name', 'reason', 'memo', 'line_user_id', 'venue', 'member_id'];

function ident(name: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new RecordError('列名を確認できません。');
  return name;
}

function labelOf(name: string) {
  return columnLabels[name] ?? name;
}

function inputOf(name: string, type: string): 'text' | 'long' | 'number' | 'bool' {
  if (BOOL.has(name)) return 'bool';
  if (LONG.has(name)) return 'long';
  if (type.toUpperCase().includes('INT')) return 'number';
  return 'text';
}

/** 台帳を開いたときに、まだ作っていない表で一覧が落ちないようにする。中身は元の定義と同じ。 */
export async function ensureRecordTables() {
  await ensureDatabase();
  await ensureMeetings();
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_registration_codes (
      email TEXT PRIMARY KEY, event_id TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
      requested_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, draft_id TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_signup_drafts(
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL, roster_id TEXT NOT NULL, profile TEXT NOT NULL,
      walk_in INTEGER NOT NULL, expires_at TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_analysis_archives(
      event_id TEXT NOT NULL, started_at INTEGER NOT NULL, answer_id TEXT NOT NULL, candidates TEXT NOT NULL,
      PRIMARY KEY(event_id, started_at, answer_id))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_automation_settings(
      id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 1, minutes INTEGER NOT NULL DEFAULT 15,
      tables INTEGER NOT NULL DEFAULT 8, connection TEXT NOT NULL DEFAULT '', checked_at INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_preparations(
      source_key TEXT PRIMARY KEY, schedule TEXT NOT NULL, meeting_id TEXT, tables INTEGER NOT NULL DEFAULT 8,
      status TEXT NOT NULL DEFAULT 'scheduled', error TEXT NOT NULL DEFAULT '', lock_until INTEGER NOT NULL DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_venue_automation(
      venue_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, minutes INTEGER NOT NULL DEFAULT 15,
      tables INTEGER NOT NULL DEFAULT 8, connection TEXT NOT NULL DEFAULT '', checked_at INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS meeting_qr_settings(meeting_id TEXT PRIMARY KEY, tables INTEGER NOT NULL)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_network_cache (
      event_id TEXT NOT NULL, member_id TEXT NOT NULL, fingerprint TEXT NOT NULL, status TEXT NOT NULL,
      matches TEXT NOT NULL DEFAULT '[]', locked_until INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(event_id, member_id))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_owner_mail_test (
      id TEXT PRIMARY KEY, state TEXT NOT NULL CHECK(state IN ('attempting','accepted','rejected','unknown')))`),
  ]);
}

async function columnsOf(table: string): Promise<Column[]> {
  const info = await env.DB.prepare(`PRAGMA table_info(${ident(table)})`).all<{ name: string; type: string; pk: number }>();
  return info.results.map((column) => ({ name: column.name, type: column.type || '', pk: Number(column.pk) }));
}

function pkColumn(columns: Column[]) {
  const keys = columns.filter((column) => column.pk > 0);
  return keys.length === 1 ? keys[0].name : null;
}

function visibleColumns(kind: RecordKind, columns: Column[]) {
  return columns.filter((column) => !columnIsSecret(column.name, kind));
}

function canEdit(kind: RecordKind, column: Column, pkName: string | null) {
  if (kind.access !== 'content') return false;
  if (column.name === pkName) return false;
  if (columnIsSecret(column.name, kind)) return false;
  if (kind.readonly?.includes(column.name)) return false;
  return true;
}

function publicId(kind: RecordKind, pkName: string | null, pkValue: unknown, rowid: number) {
  if (!pkName || columnIsSecret(pkName, kind)) return `row:${rowid}`;
  return String(pkValue ?? '');
}

async function locate(kind: RecordKind, id: string, columns: Column[]) {
  const pkName = pkColumn(columns);
  const table = ident(kind.table);
  if (id.startsWith('row:')) {
    const rowid = Number(id.slice(4));
    if (!Number.isInteger(rowid) || rowid <= 0) return null;
    const row = await env.DB.prepare(`SELECT rowid AS rowid${pkName ? `, ${ident(pkName)} AS pk` : ''} FROM ${table} WHERE rowid = ?`)
      .bind(rowid).first<{ rowid: number; pk?: unknown }>();
    return row ? { rowid: Number(row.rowid), pk: pkName ? String(row.pk ?? '') : null } : null;
  }
  if (!pkName || columnIsSecret(pkName, kind) || id.length === 0 || id.length > 300) return null;
  const row = await env.DB.prepare(`SELECT rowid AS rowid, ${ident(pkName)} AS pk FROM ${table} WHERE ${ident(pkName)} = ?`)
    .bind(id).first<{ rowid: number; pk: unknown }>();
  return row ? { rowid: Number(row.rowid), pk: String(row.pk ?? '') } : null;
}

function abilityText(kind: RecordKind) {
  if (kind.access === 'content') return '一覧で見て、開いて直し、削除できます。';
  if (kind.access === 'session') {
    return kind.invalidateSql
      ? '状態を見て、無効化するか、削除できます。秘密の値は出しません。'
      : '状態を見て、無効化として削除できます。秘密の値は出しません。';
  }
  if (kind.access === 'view-delete') return '一覧と中身を見て、削除できます。中身の書き換えはしません。';
  return '一覧と中身を見られます。書き換えと削除は専用の画面に任せています。';
}

function kindMeta(kind: RecordKind) {
  return {
    key: kind.key, group: kind.group, label: kind.label, note: kind.note, access: kind.access,
    abilities: abilityText(kind),
    canEdit: kind.access === 'content',
    canDelete: kind.access !== 'view',
    canInvalidate: Boolean(kind.invalidateSql),
  };
}

export async function listRecordCatalog() {
  await ensureRecordTables();
  return recordKinds.map(kindMeta);
}

function orderBy(kind: RecordKind, columns: Column[]) {
  if (kind.order && columns.some((column) => column.name === kind.order)) return `${ident(kind.order)} DESC, rowid DESC`;
  return 'rowid DESC';
}

function searchClause(columns: Column[], term: string) {
  const names = SEARCH.filter((name) => columns.some((column) => column.name === name));
  if (!term || !names.length) return { sql: '', binds: [] as string[] };
  const like = `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  return {
    sql: `WHERE (${names.map((name) => `${ident(name)} LIKE ? ESCAPE '\\'`).join(' OR ')})`,
    binds: names.map(() => like),
  };
}

export async function listRecords(key: string, term = '', offset = 0) {
  await ensureRecordTables();
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) {
    return { ...kindMeta(kind), rows: [], total: 0, missing: true };
  }
  const visible = visibleColumns(kind, columns);
  const where = searchClause(visible, term.trim());
  const start = Math.min(10_000, Math.max(0, Math.floor(offset)));
  const pkName = pkColumn(columns);
  const selected = ['rowid AS admin_row_id', ...visible.map((column) => LONG.has(column.name) ? `substr(${ident(column.name)}, 1, 180) AS ${ident(column.name)}` : ident(column.name))];
  const table = ident(kind.table);
  const [count, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table} ${where.sql}`).bind(...where.binds).first<{ count: number }>(),
    env.DB.prepare(`SELECT ${selected.join(', ')} FROM ${table} ${where.sql} ORDER BY ${orderBy(kind, columns)} LIMIT 50 OFFSET ?`)
      .bind(...where.binds, start).all<Record<string, unknown>>(),
  ]);
  return {
    ...kindMeta(kind), missing: false, total: Number(count?.count ?? 0), offset: start,
    rows: rows.results.map((row) => summarize(kind, visible, pkName, row)),
  };
}

function summarize(kind: RecordKind, columns: Column[], pkName: string | null, row: Record<string, unknown>) {
  const titleName = ['title', 'display_name', 'name', 'subject', 'person_name', 'email', 'category', 'kind', 'status']
    .find((name) => columns.some((column) => column.name === name));
  const bodyName = ['body', 'description', 'details', 'fit_reason', 'message_text', 'company_pr', 'memo', 'note', 'reason']
    .find((name) => columns.some((column) => column.name === name));
  const meta = columns
    .filter((column) => column.name !== titleName && column.name !== bodyName)
    .map((column) => ({ label: labelOf(column.name), value: show(row[column.name]) }))
    .filter((item) => item.value !== '—')
    .slice(0, 4)
    .map((item) => `${item.label} ${item.value}`);
  const body = bodyName ? show(row[bodyName]) : '';
  return {
    id: publicId(kind, pkName, pkName ? row[pkName] : null, Number(row.admin_row_id)),
    title: titleName && show(row[titleName]) !== '—' ? show(row[titleName]) : kind.label,
    body: body === '—' ? '' : body,
    meta,
  };
}

function show(value: unknown) {
  if (value == null || value === '') return '—';
  return String(value);
}

export async function readRecord(key: string, id: string) {
  await ensureRecordTables();
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) throw new RecordError('この記録はまだありません。');
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  return detail(kind, columns, found.rowid);
}

async function detail(kind: RecordKind, columns: Column[], rowid: number) {
  const visible = visibleColumns(kind, columns);
  const secret = columns.filter((column) => columnIsSecret(column.name, kind));
  const presence = secret.length
    ? `, (${secret.map((column) => `CASE WHEN length(ifnull(${ident(column.name)}, '')) > 0 THEN 1 ELSE 0 END`).join(' OR ')}) AS admin_secret_present`
    : ', 0 AS admin_secret_present';
  const row = await env.DB.prepare(`SELECT rowid AS admin_row_id, ${visible.map((column) => ident(column.name)).join(', ')}${presence} FROM ${ident(kind.table)} WHERE rowid = ?`)
    .bind(rowid).first<Record<string, unknown>>();
  if (!row) throw new RecordError('見つかりませんでした。');
  const pkName = pkColumn(columns);
  const hidden = Number(row.admin_secret_present) > 0;
  return {
    ...kindMeta(kind),
    id: publicId(kind, pkName, pkName ? row[pkName] : null, rowid),
    deleteWarning: kind.deleteWarning ?? 'この記録を削除します。元に戻せません。',
    invalidateWarning: kind.invalidateWarning ?? '',
    secretsNote: secret.length
      ? (hidden ? '認証用の秘密は保存されていますが、この画面には出していません。' : '認証用の秘密は入っていません。')
      : '',
    fields: visible.map((column) => ({
      name: column.name,
      label: labelOf(column.name),
      value: row[column.name] == null ? '' : String(row[column.name]),
      input: inputOf(column.name, column.type),
      editable: canEdit(kind, column, pkName),
    })),
  };
}

function normalize(column: Column, raw: unknown) {
  const input = inputOf(column.name, column.type);
  if (input === 'bool') {
    const on = raw === true || raw === 1 || raw === '1' || raw === 'true';
    const off = raw === false || raw === 0 || raw === '0' || raw === 'false';
    if (!on && !off) throw new RecordError(`${labelOf(column.name)}は、はい か いいえ で指定してください。`);
    return on ? 1 : 0;
  }
  if (input === 'number') {
    const value = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isSafeInteger(value)) throw new RecordError(`${labelOf(column.name)}は整数で指定してください。`);
    return value;
  }
  const text = String(raw ?? '');
  if (text.length > (input === 'long' ? 20_000 : 4_000)) throw new RecordError(`${labelOf(column.name)}が長すぎます。`);
  return text;
}

async function checkBusiness(table: string, pk: string | null, fields: Record<string, string | number>, actor: RecordActor) {
  if (table === 'members') {
    if (typeof fields.email === 'string') {
      const email = fields.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new RecordError('メールアドレスを確認してください。');
      const taken = await env.DB.prepare('SELECT id FROM members WHERE lower(email) = ? AND id <> ?').bind(email, pk).first();
      if (taken) throw new RecordError('そのメールアドレスは別の会員が使っています。');
      fields.email = email;
    }
    if (typeof fields.plan === 'string' && !['free', 'standard', 'premium'].includes(fields.plan)) {
      throw new RecordError('プランは、無料、スタンダード、プレミアムのいずれかにしてください。');
    }
    if (typeof fields.plan_interval === 'string' && !['month', 'year'].includes(fields.plan_interval)) {
      throw new RecordError('支払いの間隔は、月払い か 年払い にしてください。');
    }
    if (typeof fields.membership_status === 'string' && !['invited', 'active', 'past_due', 'canceled'].includes(fields.membership_status)) {
      throw new RecordError('利用状態を確認してください。');
    }
    if (fields.membership_status === 'canceled' && pk === actor.userId) throw new RecordError('ご自身の利用は止められません。');
  }
  if (table === 'ad_slots' && typeof fields.placement === 'string' && !['banner', 'list'].includes(fields.placement)) {
    throw new RecordError('掲載場所は、画面上部のバナー か 掲示板の上位 にしてください。');
  }
  if ((table === 'introductions' || table === 'ad_introductions') && typeof fields.kind === 'string' && !['referral', 'self'].includes(fields.kind)) {
    throw new RecordError('種類は、紹介 か 自社のオファー にしてください。');
  }
  if (table === 'requests' && typeof fields.status === 'string' && !['open', 'closed'].includes(fields.status)) {
    throw new RecordError('投稿の状態は、募集中 か 終了 にしてください。');
  }
}

export async function updateRecord(key: string, id: string, input: unknown, actor: RecordActor) {
  await ensureRecordTables();
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  if (kind.access !== 'content') throw new RecordError('この記録は書き換えできません。見るか、無効化するか、削除するだけです。');
  const columns = await columnsOf(kind.table);
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RecordError('直す内容がありません。');
  const pkName = pkColumn(columns);
  const entries = Object.entries(input as Record<string, unknown>).filter(([, value]) => value !== undefined);
  if (!entries.length) throw new RecordError('直す内容がありません。');
  const values: Record<string, string | number> = {};
  for (const [name, raw] of entries) {
    const column = columns.find((item) => item.name === name);
    if (!column || !canEdit(kind, column, pkName)) throw new RecordError(`${labelOf(name)}は変更できません。`);
    values[name] = normalize(column, raw);
  }
  await checkBusiness(kind.table, found.pk, values, actor);
  const names = Object.keys(values);
  await env.DB.prepare(`UPDATE ${ident(kind.table)} SET ${names.map((name) => `${ident(name)} = ?`).join(', ')} WHERE rowid = ?`)
    .bind(...names.map((name) => values[name]), found.rowid).run();
  return detail(kind, columns, found.rowid);
}

async function removeStoredImages(keys: string[]) {
  const unique = [...new Set(keys.filter(Boolean))];
  if (!unique.length) return;
  try {
    await Promise.allSettled(unique.map((key) => env.AVATARS.delete(key)));
  } catch { /* 画像が置けない環境では、記録の削除だけ通す */ }
}

async function removeMember(memberId: string) {
  const member = await env.DB.prepare('SELECT avatar_key AS avatarKey FROM members WHERE id = ?').bind(memberId).first<{ avatarKey: string }>();
  if (!member) throw new RecordError('見つかりませんでした。');
  const [requests, ads, cards, messages] = await Promise.all([
    env.DB.prepare('SELECT id, image_count AS imageCount FROM requests WHERE author_id = ?').bind(memberId).all<{ id: string; imageCount: number }>(),
    env.DB.prepare('SELECT id, image_version AS imageVersion FROM ad_slots WHERE member_id = ?').bind(memberId).all<{ id: string; imageVersion: number }>(),
    env.DB.prepare('SELECT image_key AS imageKey FROM business_cards WHERE owner_id = ?').bind(memberId).all<{ imageKey: string }>(),
    env.DB.prepare(`SELECT image_key AS imageKey FROM direct_messages WHERE (sender_id = ?1 OR recipient_id = ?1) AND image_key <> ''
      UNION ALL SELECT image_key FROM introduction_messages WHERE sender_id = ?1 AND image_key <> ''
      UNION ALL SELECT image_key FROM ad_introduction_messages WHERE sender_id = ?1 AND image_key <> ''`)
      .bind(memberId).all<{ imageKey: string }>(),
  ]);
  const statements = [
    `DELETE FROM introduction_messages WHERE sender_id = ?1 OR introduction_id IN (SELECT id FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1))`,
    `DELETE FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM ad_introduction_messages WHERE sender_id = ?1 OR ad_introduction_id IN (SELECT id FROM ad_introductions WHERE introducer_id = ?1 OR ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1))`,
    `DELETE FROM ad_introductions WHERE introducer_id = ?1 OR ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)`,
    `DELETE FROM ad_daily WHERE ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)`,
    `DELETE FROM ad_slots WHERE member_id = ?1`,
    `DELETE FROM request_comments WHERE member_id = ?1 OR thread_with = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM request_reports WHERE reporter_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM requests WHERE author_id = ?1`,
    `DELETE FROM survey_introductions WHERE member_id = ?1 OR survey_id IN (SELECT id FROM matching_surveys WHERE member_id = ?1)`,
    `DELETE FROM matching_surveys WHERE member_id = ?1`,
    `DELETE FROM direct_messages WHERE sender_id = ?1 OR recipient_id = ?1`,
    `DELETE FROM referral_credits WHERE inviter_id = ?1 OR invitee_id = ?1`,
    `DELETE FROM feedback WHERE member_id = ?1`,
    `DELETE FROM attendance_people WHERE owner_id = ?1 OR event_id IN (SELECT id FROM attendance_events WHERE owner_id = ?1)`,
    `DELETE FROM attendance_events WHERE owner_id = ?1`,
    `DELETE FROM business_cards WHERE owner_id = ?1`,
    `DELETE FROM push_subscriptions WHERE member_id = ?1`,
    `DELETE FROM mobile_push_tokens WHERE member_id = ?1`,
    `DELETE FROM mobile_oauth_handoffs WHERE token_hash IN (SELECT token_hash FROM mobile_sessions WHERE member_id = ?1)`,
    `DELETE FROM line_oauth_flows WHERE member_id = ?1 OR session_hash IN (SELECT token_hash FROM mobile_sessions WHERE member_id = ?1) OR session_hash IN (SELECT token_hash FROM line_sessions WHERE member_id = ?1) OR draft_id IN (SELECT id FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1))`,
    `DELETE FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1)`,
    `DELETE FROM line_privacy_grants WHERE member_id = ?1`,
    `DELETE FROM line_privacy_codes WHERE member_id = ?1`,
    `DELETE FROM line_notification_outbox WHERE member_id = ?1`,
    `DELETE FROM line_sessions WHERE member_id = ?1`,
    `DELETE FROM line_data_origins WHERE member_id = ?1`,
    `DELETE FROM line_accounts WHERE member_id = ?1`,
    `DELETE FROM mobile_sessions WHERE member_id = ?1`,
    `DELETE FROM mobile_auth_codes WHERE email = (SELECT email FROM members WHERE id = ?1)`,
    `DELETE FROM meeting_registration_codes WHERE email = (SELECT email FROM members WHERE id = ?1)`,
    `DELETE FROM meeting_member_links WHERE member_id = ?1`,
    `DELETE FROM thread_reads WHERE member_id = ?1`,
    `DELETE FROM thread_hides WHERE member_id = ?1`,
    `DELETE FROM member_days WHERE member_id = ?1`,
    `DELETE FROM member_product_events WHERE member_id = ?1`,
    `DELETE FROM gacha_days WHERE member_id = ?1`,
    `DELETE FROM gacha_draws WHERE member_id = ?1`,
    `DELETE FROM ad_gifts WHERE member_id = ?1`,
    `DELETE FROM mail_campaign_recipients WHERE member_id = ?1`,
    `UPDATE members SET invited_by = '' WHERE invited_by = ?1`,
    `DELETE FROM members WHERE id = ?1`,
  ];
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql).bind(memberId)));
  const keys = [
    member.avatarKey,
    ...cards.results.map((row) => row.imageKey),
    ...messages.results.map((row) => row.imageKey),
    ...ads.results.filter((row) => row.imageVersion).map((row) => `ad-images/${row.id}`),
    ...requests.results.flatMap((row) => {
      const images = [`request-videos/${row.id}`];
      for (let index = 0; index < Math.max(1, row.imageCount || 0); index += 1) {
        images.push(index === 0 ? `request-thumbs/${row.id}` : `request-thumbs/${row.id}/${index}`);
        images.push(index === 0 ? `request-images/${row.id}` : `request-images/${row.id}/${index}`);
      }
      return images;
    }),
  ];
  await removeStoredImages(keys);
}

async function imageKey(table: string, rowid: number, columns: Column[]) {
  if (!columns.some((column) => column.name === 'image_key')) return [];
  const row = await env.DB.prepare(`SELECT image_key AS imageKey FROM ${ident(table)} WHERE rowid = ?`).bind(rowid).first<{ imageKey: string }>();
  return row?.imageKey ? [row.imageKey] : [];
}

export async function deleteRecord(key: string, id: string, confirm: boolean, actor: RecordActor) {
  await ensureRecordTables();
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  if (kind.access === 'view') throw new RecordError('この記録はここでは削除できません。');
  if (confirm !== true) throw new RecordError('削除する前に確認が必要です。');
  const columns = await columnsOf(kind.table);
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  if (kind.remove === 'member') {
    if (found.pk === actor.userId) throw new RecordError('ご自身の会員記録は削除できません。');
    await removeMember(found.pk ?? '');
    return;
  }
  if (kind.remove === 'request') {
    await adminDeleteRequest(found.pk ?? '');
    return;
  }
  if (kind.remove === 'ad') {
    await adminDeleteAd(found.pk ?? '');
    return;
  }
  const images = await imageKey(kind.table, found.rowid, columns);
  if (kind.beforeDelete?.length) {
    await env.DB.batch(kind.beforeDelete.map((sql) => env.DB.prepare(sql).bind(found.rowid)));
  }
  await env.DB.prepare(`DELETE FROM ${ident(kind.table)} WHERE rowid = ?`).bind(found.rowid).run();
  await removeStoredImages(images);
}

export async function invalidateRecord(key: string, id: string, confirm: boolean) {
  await ensureRecordTables();
  const kind = recordKind(key);
  if (!kind?.invalidateSql) throw new RecordError('この記録は無効化できません。');
  if (confirm !== true) throw new RecordError('無効にする前に確認が必要です。');
  const columns = await columnsOf(kind.table);
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  const result = await env.DB.prepare(kind.invalidateSql).bind(found.rowid).run();
  if (!result.meta?.changes) throw new RecordError('すでに無効か、取り消せる状態ではありません。');
  return detail(kind, columns, found.rowid);
}
