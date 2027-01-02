// 管理画面の台帳。getAdmin() を通ったAPIからだけ呼ぶ。
// 秘密の列は SELECT しない。無効化で消すときも、値をレスポンスに載せない。
import { env } from 'cloudflare:workers';
import { annotationStates } from './admin-history-annotations';
import { adminHistoryRef, adminHistorySourceValues, supportsAdminHistory } from './admin-history-refs';
import { profileDesignKeys } from './profile-design';
import { adImageObjectKey, mediaRefsInstalled, removeMediaObjects, requestMediaObjectKeys } from './admin-media-storage';
import { columnIsSecret, columnLabels, recordKind, recordKinds, type RecordKind } from './admin-record-catalog';
import { adminDeleteAd, adminDeleteRequest } from './admin';
import { deleteRecordConfig, recordConfigCanDelete, recordConfigCanEdit, recordConfigUpdateGuard, validateRecordConfig } from './admin-record-config';

export class RecordError extends Error {}

export type RecordActor = { userId: string; email: string };

type Column = { name: string; type: string; pk: number };

const LONG = new Set(['body', 'description', 'details', 'fit_reason', 'message_text', 'company_pr', 'memo', 'note', 'answer', 'profile', 'candidates', 'result', 'matches', 'schedule', 'ocr_text', 'preparations', 'industry_tags', 'keywords', 'industries_json', 'notify_industries', 'recommendation_keywords', 'source']);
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
  if (kind.editOnly && !kind.editOnly.includes(column.name)) return false;
  return true;
}

function publicId(kind: RecordKind, pkName: string | null, pkValue: unknown, rowid: number, createdAt?: unknown) {
  if (kind.key === 'meeting-operators') return `op:${rowid}:${Number(createdAt)}`;
  if (!pkName || columnIsSecret(pkName, kind)) return `row:${rowid}`;
  return String(pkValue ?? '');
}

async function locate(kind: RecordKind, id: string, columns: Column[]): Promise<{rowid: number; pk: string | null; operatorCreatedAt?: number} | null> {
  if (kind.key === 'meeting-operators') {
    // A new assignment can reuse a deleted SQLite rowid. Cannot target it with an old action.
    const parts = /^op:([1-9]\d*):(\d+)$/.exec(id);
    if (!parts) return null;
    const [rowid, operatorCreatedAt] = parts.slice(1).map(Number);
    if (!Number.isSafeInteger(rowid) || !Number.isSafeInteger(operatorCreatedAt)) return null;
    const found = await env.DB.prepare('SELECT 1 FROM meeting_operators WHERE rowid=? AND created_at=?').bind(rowid, operatorCreatedAt).first();
    return found ? {rowid, pk: null, operatorCreatedAt} : null;
  }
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
  if (kind.invalidateSql) return '一覧と中身を見られます。条件を満たす場合は取り消せます。';
  return '一覧と中身を見られます。書き換えと削除はできません。';
}

function kindMeta(kind: RecordKind) {
  return {
    key: kind.key, group: kind.group, label: kind.label, note: kind.note, access: kind.access,
    abilities: abilityText(kind),
    canEdit: kind.access === 'content',
    canDelete: kind.access !== 'view',
    canInvalidate: Boolean(kind.invalidateSql),
    supportsHistory: supportsAdminHistory(kind.key),
  };
}

export async function listRecordCatalog() {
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
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) {
    return { ...kindMeta(kind), rows: [], total: 0, missing: true };
  }
  const visible = visibleColumns(kind, columns);
  const where = searchClause(visible, term.trim());
  const start = Math.min(10_000, Math.max(0, Math.floor(Number.isFinite(offset) ? offset : 0)));
  const pkName = pkColumn(columns);
  const selected = ['rowid AS admin_row_id', ...visible.map((column) => LONG.has(column.name) ? `substr(${ident(column.name)}, 1, 180) AS ${ident(column.name)}` : ident(column.name))];
  const table = ident(kind.table);
  const [count, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS count FROM ${table} ${where.sql}`).bind(...where.binds).first<{ count: number }>(),
    env.DB.prepare(`SELECT ${selected.join(', ')} FROM ${table} ${where.sql} ORDER BY ${orderBy(kind, columns)} LIMIT 50 OFFSET ?`)
      .bind(...where.binds, start).all<Record<string, unknown>>(),
  ]);
  const summaries = rows.results.map((row) => summarize(kind, visible, pkName, row));
  const refs = supportsAdminHistory(kind.key) ? await Promise.all(rows.results.map((row) => adminHistoryRef(kind.key, row))) : [];
  const states = await annotationStates(kind.key, refs.flatMap((ref) => ref ? [ref] : []));
  return {
    ...kindMeta(kind), missing: false, total: Number(count?.count ?? 0), offset: start,
    rows: summaries.map((row, index) => ({ ...row, history: states.get(refs[index] ?? '') ?? null })),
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
    id: publicId(kind, pkName, pkName ? row[pkName] : null, Number(row.admin_row_id), row.created_at),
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
  const editField = (column: Column) => canEdit(kind, column, pkName) && recordConfigCanEdit(kind.key, column.name, row);
  const meta = kindMeta(kind);
  return {
    ...meta,
    canEdit: meta.canEdit && visible.some(editField),
    canDelete: meta.canDelete && (recordConfigCanDelete(kind.key, row) ?? true),
    historyEligible: !!adminHistorySourceValues(kind.key, row),
    canInvalidate: meta.canInvalidate && (kind.key !== 'line-notifications' || row.status === 'pending'),
    id: publicId(kind, pkName, pkName ? row[pkName] : null, rowid, row.created_at),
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
      editable: editField(column),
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
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  if (kind.access !== 'content') throw new RecordError('この記録は書き換えできません。見るか、無効化するか、削除するだけです。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) throw new RecordError('この記録はまだありません。');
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
  validateRecordConfig(kind.key, found.pk, values);
  const names = Object.keys(values);
  const guard = found.operatorCreatedAt === undefined ? recordConfigUpdateGuard(kind, values) : {
    sql: 'created_at = ?', args: [found.operatorCreatedAt], error: '担当者の記録が変更されました。開き直してください。',
  };
  // Email correction is a transfer: advance the assignment timestamp so old dialogs
  // can no longer edit or revoke the new assignee using the preceding row reference.
  const transferringOperator = found.operatorCreatedAt !== undefined;
  const changes = names.map((name) => `${ident(name)} = ?`).join(', ');
  const transfer = transferringOperator ? ', created_at = max(created_at + 1, ?)' : '';
  const result = await env.DB.prepare(`UPDATE ${ident(kind.table)} SET ${changes}${transfer} WHERE rowid = ?${guard ? ` AND (${guard.sql})` : ''}`)
    .bind(...names.map((name) => values[name]), ...(transferringOperator ? [Date.now()] : []), found.rowid, ...(guard?.args ?? [])).run();
  if (guard && !result.meta.changes) throw new RecordError(guard.error);
  return detail(kind, columns, found.rowid);
}

async function removeMember(memberId: string) {
  const member = await env.DB.prepare('SELECT avatar_key AS avatarKey FROM members WHERE id = ?').bind(memberId).first<{ avatarKey: string }>();
  if (!member) throw new RecordError('見つかりませんでした。');
  const [requests, ads, cards, messages] = await Promise.all([
    env.DB.prepare('SELECT id, image_count AS imageCount, image_version AS imageVersion, video_version AS videoVersion FROM requests WHERE author_id = ?').bind(memberId).all<{ id: string; imageCount: number; imageVersion: number; videoVersion: number }>(),
    env.DB.prepare('SELECT id, image_version AS imageVersion FROM ad_slots WHERE member_id = ?').bind(memberId).all<{ id: string; imageVersion: number }>(),
    env.DB.prepare('SELECT image_key AS imageKey FROM business_cards WHERE owner_id = ?').bind(memberId).all<{ imageKey: string }>(),
    env.DB.prepare(`SELECT image_key AS imageKey FROM direct_messages WHERE (sender_id = ?1 OR recipient_id = ?1) AND image_key <> ''
      UNION ALL SELECT image_key FROM introduction_messages WHERE image_key <> '' AND (sender_id = ?1 OR introduction_id IN (SELECT id FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)))
      UNION ALL SELECT image_key FROM ad_introduction_messages WHERE image_key <> '' AND (sender_id = ?1 OR ad_introduction_id IN (SELECT id FROM ad_introductions WHERE introducer_id = ?1 OR ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)))`)
      .bind(memberId).all<{ imageKey: string }>(),
  ]);
  const keys = [
    member.avatarKey,
    ...(await profileDesignKeys(memberId)),
    ...cards.results.map((row) => row.imageKey),
    ...messages.results.map((row) => row.imageKey),
    ...(await Promise.all(ads.results.map(async (row) => [`ad-images/${row.id}`, await adImageObjectKey(row.id, row.imageVersion)]))).flat(),
    ...(await Promise.all(requests.results.map(requestMediaObjectKeys))).flat(),
  ];
  const statements = [
    ...(await mediaRefsInstalled() ? [
    `DELETE FROM admin_media_refs WHERE (slot_group = 'ad-image' AND record_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)) OR (slot_group IN ('request-photos','request-video') AND record_id IN (SELECT id FROM requests WHERE author_id = ?1))`,
    ] : []),
    `DELETE FROM introduction_messages WHERE sender_id = ?1 OR introduction_id IN (SELECT id FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1))`,
    `DELETE FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM ad_introduction_messages WHERE sender_id = ?1 OR ad_introduction_id IN (SELECT id FROM ad_introductions WHERE introducer_id = ?1 OR ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1))`,
    `DELETE FROM ad_introductions WHERE introducer_id = ?1 OR ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)`,
    `DELETE FROM ad_daily WHERE ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?1)`,
    `DELETE FROM ad_slots WHERE member_id = ?1`,
    `DELETE FROM request_comments WHERE member_id = ?1 OR thread_with = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM request_reports WHERE reporter_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)`,
    `DELETE FROM member_blocks WHERE blocker_id = ?1 OR blocked_id = ?1`,
    `DELETE FROM member_reports WHERE reporter_id = ?1 OR target_member_id = ?1`,
    `DELETE FROM requests WHERE author_id = ?1`,
    `DELETE FROM member_drafts WHERE member_id = ?1`,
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
    `DELETE FROM line_signup_handoffs WHERE draft_id IN (SELECT id FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1))`,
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
  return { cleanupPending: await removeMediaObjects(keys) };
}

export async function deleteRecord(key: string, id: string, confirm: boolean, actor: RecordActor) {
  const kind = recordKind(key);
  if (!kind) throw new RecordError('その記録はありません。');
  if (kind.access === 'view') throw new RecordError('この記録はここでは削除できません。');
  if (confirm !== true) throw new RecordError('削除する前に確認が必要です。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) throw new RecordError('この記録はまだありません。');
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  if (kind.remove === 'member') {
    if (found.pk === actor.userId) throw new RecordError('ご自身の会員記録は削除できません。');
    return removeMember(found.pk ?? '');
  }
  if (found.operatorCreatedAt !== undefined) {
    const result = await env.DB.prepare('DELETE FROM meeting_operators WHERE rowid=? AND created_at=?').bind(found.rowid, found.operatorCreatedAt).run();
    if (!result.meta.changes) throw new RecordError('担当者の記録が変更されました。開き直してください。');
    return;
  }
  if (await deleteRecordConfig(kind, found.rowid)) return;
  if (kind.remove === 'request') return adminDeleteRequest(found.pk ?? '');
  if (kind.remove === 'ad') return adminDeleteAd(found.pk ?? '');
  // Return keys from the rows actually deleted in the D1 batch, not a stale pre-read
  // that could miss an attachment replaced by a concurrent (successful) edit.
  let before = (kind.beforeDelete ?? []).map((sql) => env.DB.prepare(sql).bind(found.rowid));
  if (kind.table === 'introductions' || kind.table === 'ad_introductions') {
    const [children, reference] = kind.table === 'introductions'
      ? ['introduction_messages', 'introduction_id'] : ['ad_introduction_messages', 'ad_introduction_id'];
    before = [env.DB.prepare(`DELETE FROM ${children} WHERE ${reference} IN
      (SELECT id FROM ${ident(kind.table)} WHERE rowid = ?) RETURNING image_key AS key`).bind(found.rowid)];
  }
  const returning = columns.some((column) => column.name === 'image_key') ? ' RETURNING image_key AS key' : '';
  const results = await env.DB.batch<{ key?: string }>([
    ...before,
    env.DB.prepare(`DELETE FROM ${ident(kind.table)} WHERE rowid = ?${returning}`).bind(found.rowid),
  ]);
  const images = results.flatMap((result) => result.results.map((row) => row.key ?? ''));
  return { cleanupPending: await removeMediaObjects(images) };
}

export async function invalidateRecord(key: string, id: string, confirm: boolean) {
  const kind = recordKind(key);
  if (!kind?.invalidateSql) throw new RecordError('この記録は無効化できません。');
  if (confirm !== true) throw new RecordError('無効にする前に確認が必要です。');
  const columns = await columnsOf(kind.table);
  if (!columns.length) throw new RecordError('この記録はまだありません。');
  const found = await locate(kind, id, columns);
  if (!found) throw new RecordError('見つかりませんでした。');
  const result = await env.DB.prepare(kind.invalidateSql).bind(found.rowid).run();
  if (!result.meta?.changes) throw new RecordError('すでに無効か、取り消せる状態ではありません。');
  return detail(kind, columns, found.rowid);
}
