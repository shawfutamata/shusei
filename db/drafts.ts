import { env } from 'cloudflare:workers';
import { ensureDatabase } from '@/db/data';

export type DraftKind = 'request' | 'ad';

export type MemberDraft = {
  id: string;
  kind: DraftKind;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

const DRAFT_LIMIT = 20;
const PAYLOAD_MAX = 20_000;

function isDraftKind(value: unknown): value is DraftKind {
  return value === 'request' || value === 'ad';
}

function parsePayload(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function cleanPayload(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('下書きの内容を確認してください。');
  const payload = input as Record<string, unknown>;
  const encoded = JSON.stringify(payload);
  if (encoded.length > PAYLOAD_MAX) throw new Error('下書きの内容が長すぎます。');
  return payload;
}

export async function listMemberDrafts(memberId: string, kind?: DraftKind): Promise<MemberDraft[]> {
  await ensureDatabase();
  const rows = kind
    ? await env.DB.prepare('SELECT id, kind, payload, created_at AS createdAt, updated_at AS updatedAt FROM member_drafts WHERE member_id = ? AND kind = ? ORDER BY updated_at DESC')
      .bind(memberId, kind).all<{ id: string; kind: string; payload: string; createdAt: string; updatedAt: string }>()
    : await env.DB.prepare('SELECT id, kind, payload, created_at AS createdAt, updated_at AS updatedAt FROM member_drafts WHERE member_id = ? ORDER BY updated_at DESC')
      .bind(memberId).all<{ id: string; kind: string; payload: string; createdAt: string; updatedAt: string }>();
  return rows.results.filter((row) => isDraftKind(row.kind)).map((row) => ({
    id: row.id, kind: row.kind as DraftKind, payload: parsePayload(row.payload), createdAt: row.createdAt, updatedAt: row.updatedAt,
  }));
}

export async function getMemberDraft(memberId: string, id: string): Promise<MemberDraft | null> {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT id, kind, payload, created_at AS createdAt, updated_at AS updatedAt FROM member_drafts WHERE id = ? AND member_id = ?')
    .bind(id, memberId).first<{ id: string; kind: string; payload: string; createdAt: string; updatedAt: string }>();
  if (!row || !isDraftKind(row.kind)) return null;
  return { id: row.id, kind: row.kind, payload: parsePayload(row.payload), createdAt: row.createdAt, updatedAt: row.updatedAt };
}

export async function saveMemberDraft(memberId: string, input: { id?: string; kind: unknown; payload: unknown }): Promise<MemberDraft> {
  await ensureDatabase();
  if (!isDraftKind(input.kind)) throw new Error('下書きの種類を確認してください。');
  const payload = cleanPayload(input.payload);
  const now = new Date().toISOString();
  if (input.id) {
    const current = await getMemberDraft(memberId, input.id);
    if (!current) throw new Error('この下書きは保存できません。');
    if (current.kind !== input.kind) throw new Error('下書きの種類は変えられません。');
    await env.DB.prepare('UPDATE member_drafts SET payload = ?, updated_at = ? WHERE id = ? AND member_id = ?')
      .bind(JSON.stringify(payload), now, input.id, memberId).run();
    return { ...current, payload, updatedAt: now };
  }
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM member_drafts WHERE member_id = ? AND kind = ?')
    .bind(memberId, input.kind).first<{ n: number }>();
  if ((count?.n ?? 0) >= DRAFT_LIMIT) throw new Error(`下書きは${DRAFT_LIMIT}件までです。不要な下書きを削除してください。`);
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO member_drafts (id, member_id, kind, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, memberId, input.kind, JSON.stringify(payload), now, now).run();
  return { id, kind: input.kind, payload, createdAt: now, updatedAt: now };
}

export async function deleteMemberDraft(memberId: string, id: string) {
  await ensureDatabase();
  const result = await env.DB.prepare('DELETE FROM member_drafts WHERE id = ? AND member_id = ?').bind(id, memberId).run();
  if (!result.meta.changes) throw new Error('この下書きは削除できません。');
}
