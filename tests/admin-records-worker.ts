import { env } from 'cloudflare:workers';
import { setTestAccess } from './fixtures/meeting-platform-auth';
import { getAdmin } from '../app/admin-auth';
import { GET as catalogGet } from '../app/api/admin/records/route';
import { GET as listGet } from '../app/api/admin/records/[kind]/route';
import { DELETE, GET as readGet, PATCH, POST } from '../app/api/admin/records/[kind]/[id]/route';
import { recordKinds, internalRecordTables } from '../db/admin-record-catalog';
import { getMobileSessionAccess, hashMobileSecret } from '../db/data';
import { GET as auditGet } from '../app/api/admin/record-audit/route';
import { withAdminRecordAudit } from '../db/admin-record-audit';
import { seedAdminRecordSchema } from './fixtures/admin-record-schema';
// @ts-expect-error bundled as fixture text by the test runner
import auditSchema from '../db/migrations/0011_admin_record_audit.sql';
import { checkRecordConfiguration } from './admin-record-config-checks';
import { checkAdminHistoryAnnotations } from './admin-history-annotations-checks';

const secrets = {
  pushKey: 'PUSH-P256-SECRET',
  pushAuth: 'PUSH-AUTH-SECRET',
  pushEndpoint: 'https://push.example.test/SECRET-ENDPOINT',
  sessionHash: 'SESSION-HASH-SECRET',
  cipher: 'OAUTH-CIPHERTEXT-SECRET',
  codeHash: 'AUTH-CODE-HASH-SECRET',
  lineCipher: 'LINE-CIPHERTEXT-SECRET',
};

export default { async fetch() {
  const checks: string[] = [];
  const ok = (value: unknown, name: string) => { if (!value) throw new Error(name); checks.push(name); };
  const params = (kind: string, id = '') => ({ params: Promise.resolve({ kind, id }) });
  async function call(email: string | null, path: string, method: 'GET' | 'PATCH' | 'DELETE' | 'POST' = 'GET', body?: unknown) {
    setTestAccess(email);
    const url = new URL(path || '/', 'https://test.example');
    const [kind = '', id = ''] = url.pathname.split('/').filter(Boolean);
    const request = new Request(url, {
      method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
    });
    if (!kind) return catalogGet();
    if (!id && method === 'GET') return listGet(request, params(kind));
    if (method === 'GET') return readGet(request, params(kind, id));
    if (method === 'PATCH') return PATCH(request, params(kind, id));
    if (method === 'DELETE') return DELETE(request, params(kind, id));
    return POST(request, params(kind, id));
  }
  const json = async (response: Response) => ({ status: response.status, text: await response.clone().text(), body: await response.json() as Record<string, unknown> });

  ok((await call(null, '')).status === 404, 'anonymous catalog is hidden');
  ok((await call('operator@example.com', '')).status === 404, 'venue operator cannot open the ledger');
  ok((await call('stranger@example.com', 'members')).status === 404, 'ordinary member cannot list records');
  setTestAccess('operator@example.com');
  ok(!await getAdmin(), 'venue operator is not a platform admin');

  const catalog = await json(await call('platform@example.com', ''));
  ok(catalog.status === 200, 'admin can open the catalog');
  const kinds = catalog.body.kinds as { key: string; table?: string; access: string }[];
  ok(Array.isArray(kinds) && kinds.some((kind) => kind.key === 'members' && kind.access === 'content'), 'members are editable');
  ok(kinds.some((kind) => kind.key === 'direct-messages'), 'messages are listed');
  ok(kinds.some((kind) => kind.key === 'business-cards'), 'business cards are listed');
  ok(kinds.some((kind) => kind.key === 'mobile-sessions' && kind.access === 'session'), 'sessions stay view and revoke');

  const emptyList = await json(await call('platform@example.com', 'members'));
  ok(emptyList.status === 200 && emptyList.body.missing === true, 'missing table is reported without initializing it');
  ok(!(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name='members'").first()), 'catalog and list GET never create schema');
  const unavailable = await call('platform@example.com', 'members/example', 'PATCH', { fields: { company: 'new' } });
  ok(unavailable.status === 503, 'mutations fail closed without the audit schema');

  await seedAdminRecordSchema();

  const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>();
  const known = new Set(recordKinds.map((kind) => kind.table));
  const internal = new Set<string>(internalRecordTables);
  const missing = tables.results.map((row) => row.name).filter((name) => !known.has(name) && !internal.has(name));
  ok([...internal].every(name => !known.has(name)), 'internal audit, media and community tables are not exposed as records');
  ok(missing.length === 0, `every table is in the ledger: ${missing.join(',')}`);
  for (const table of internalRecordTables.filter(name => name.startsWith('social_')||name==='follow_notices'||name==='profile_designs')) {
    for (const key of [table, table.replace(/_/g, '-')]) {
      ok((await call('platform@example.com', key)).status === 404, `community ${key} is not exposed by the generic ledger`);
      ok((await call('platform@example.com', `${key}/1`)).status === 404, `community ${key} detail is not exposed by the generic ledger`);
    }
  }

  for (const sql of String(auditSchema).split(';').map((sql) => sql.trim()).filter(Boolean)) {
    await env.DB.prepare(sql).run();
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO members (id, email, display_name, company, created_at) VALUES ('desk-member', 'desk@example.test', '台帳会員', '台帳会社', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO members (id, email, display_name, created_at) VALUES ('test-platform@example.com', 'platform@example.com', '運営', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO members (id, email, display_name, created_at) VALUES ('desk-keep', 'keep@example.test', '残す人', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO requests (id, author_id, category, title, description, budget_label, area, deadline, created_at)
      VALUES ('desk-request', 'desk-member', 'project', '古い見出し', '本文', '応相談', '東京', '2026-12-31', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO introductions (id, request_id, introducer_id, person_name, person_company, relationship, fit_reason, consent_confirmed, kind, created_at)
      VALUES ('desk-intro', 'desk-request', 'desk-member', '紹介先', '紹介会社', '取引先', '合う理由の原文', 1, 'referral', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO introduction_messages (id, introduction_id, sender_id, body, created_at) VALUES ('desk-imsg', 'desk-intro', 'desk-member', 'オファー本文SECRET-BODY', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO direct_messages (id, pair_key, sender_id, recipient_id, body, created_at) VALUES ('desk-dm', 'desk-keep:desk-member', 'desk-member', 'desk-keep', 'じかの本文', ?)`).bind(now),
    env.DB.prepare(`INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at, updated_at) VALUES (?, 'desk-member', ?, ?, ?, ?)`).bind(secrets.pushEndpoint, secrets.pushKey, secrets.pushAuth, now, now),
    env.DB.prepare(`INSERT INTO mobile_sessions (token_hash, member_id, expires_at, created_at, last_seen_at) VALUES (?, 'desk-member', ?, ?, ?)`).bind(secrets.sessionHash, '2099-01-01T00:00:00.000Z', now, now),
    env.DB.prepare(`INSERT INTO mobile_oauth_handoffs (code_hash, token_hash, ciphertext, iv, app_state_hash, expires_at) VALUES ('handoff-hash', ?, ?, 'iv-secret', 'state-secret', 1)`).bind(secrets.sessionHash, secrets.cipher),
    env.DB.prepare(`INSERT INTO mobile_auth_codes (email, code_hash, expires_at, requested_at) VALUES ('desk@example.test', ?, ?, ?)`).bind(secrets.codeHash, now, now),
    env.DB.prepare(`INSERT INTO business_cards (id, owner_id, name, company, exchange_date, image_key, image_content_type, created_at, updated_at)
      VALUES ('desk-card', 'desk-member', '名刺太郎', '名刺会社', '2026-12-01', '', 'image/jpeg', ?, ?)`).bind(now, now),
    env.DB.prepare(`INSERT INTO line_accounts (member_id, provider_id, line_user_id, display_name, linked_at, consent_version) VALUES ('desk-member', 'fixture', 'LINE-USER', 'ライン名', ?, 'consent')`).bind(now),
    env.DB.prepare(`INSERT INTO line_authorizations (member_id, provider_id, channel_id, subject, ciphertext, iv, key_version, expires_at, status, revision, updated_at)
      VALUES ('desk-member', 'fixture', 'channel', 'LINE-USER', ?, 'iv-secret', 'v1', 1, 'active', 'rev', 1)`).bind(secrets.lineCipher),
  ]);

  const sessionToken = 'fixture-token-for-read-only-session-check';
  const sessionHash = await hashMobileSecret(sessionToken);
  const untouchedTime = '2026-05-01T00:00:00.000Z';
  await env.DB.prepare(`INSERT INTO mobile_sessions (token_hash, member_id, expires_at, created_at, last_seen_at)
    VALUES (?, 'test-platform@example.com', '2099-01-01T00:00:00.000Z', ?, ?)`).bind(sessionHash, now, untouchedTime).run();
  ok((await getMobileSessionAccess(sessionToken, { readOnly: true }))?.user.userId === 'test-platform@example.com', 'read-only path accepts a valid real fixture session');
  ok((await env.DB.prepare('SELECT last_seen_at AS value FROM mobile_sessions WHERE token_hash=?').bind(sessionHash).first<{ value: string }>())?.value === untouchedTime, 'read-only auth does not touch last_seen_at');

  const messageList = await json(await call('platform@example.com', 'introduction-messages?q=オファー本文'));
  ok(messageList.status === 200 && messageList.text.includes('オファー本文SECRET-BODY'), 'message body is visible');
  const pushList = await json(await call('platform@example.com', 'push-subscriptions'));
  ok(pushList.status === 200 && !pushList.text.includes(secrets.pushKey) && !pushList.text.includes(secrets.pushAuth) && !pushList.text.includes('SECRET-ENDPOINT'), 'push secrets stay off the list');
  const pushId = ((pushList.body.rows as { id: string }[])[0] ?? {}).id;
  ok(Boolean(pushId), 'push row has an id that is not the secret');
  const pushDetail = await json(await call('platform@example.com', `push-subscriptions/${pushId}`));
  ok(pushDetail.status === 200 && !pushDetail.text.includes(secrets.pushKey) && pushDetail.text.includes('秘密'), 'push detail hides keys and says so');
  ok((await call('platform@example.com', `push-subscriptions/${pushId}`, 'PATCH', { fields: { p256dh: 'nope' } })).status === 400, 'push keys cannot be edited');

  const handoff = await json(await call('platform@example.com', 'mobile-oauth-handoffs'));
  ok(handoff.status === 200 && !handoff.text.includes(secrets.cipher) && !handoff.text.includes('handoff-hash'), 'oauth handoff ciphertext stays hidden');
  const codes = await json(await call('platform@example.com', 'mobile-auth-codes'));
  ok(codes.status === 200 && !codes.text.includes(secrets.codeHash), 'login code hash stays hidden');
  const lineAuth = await json(await call('platform@example.com', 'line-authorizations'));
  ok(lineAuth.status === 200 && !lineAuth.text.includes(secrets.lineCipher), 'LINE ciphertext stays hidden');
  const lineId = ((lineAuth.body.rows as { id: string }[])[0] ?? {}).id;
  const invalidated = await json(await call('platform@example.com', `line-authorizations/${lineId}`, 'POST', { action: 'invalidate', confirm: true }));
  ok(invalidated.status === 200 && !invalidated.text.includes(secrets.lineCipher), 'invalidating LINE auth does not reveal the ciphertext');
  ok((await call('platform@example.com', `line-authorizations/${lineId}`, 'POST', { action: 'invalidate', confirm: false })).status === 400, 'invalidate without confirmation is refused');

  const sessions = await json(await call('platform@example.com', 'mobile-sessions'));
  const sessionId = (sessions.body.rows as { id: string; meta: string[] }[]).find(row => row.meta.some(value => value.includes('desk-member')))?.id;
  ok(Boolean(sessionId) && !sessions.text.includes(secrets.sessionHash), 'session hash is not the row id');
  const revoked = await json(await call('platform@example.com', `mobile-sessions/${sessionId}`, 'POST', { action: 'invalidate', confirm: true }));
  ok(revoked.status === 200 && !revoked.text.includes(secrets.sessionHash) && revoked.text.includes('2000-01-01'), 'session can be expired without showing the token');

  const edited = await json(await call('platform@example.com', 'requests/desk-request', 'PATCH', { fields: { title: '直した見出し', description: '直した本文' } }));
  ok(edited.status === 200 && edited.text.includes('直した見出し'), 'request content can be edited');
  const intro = await json(await call('platform@example.com', 'introductions/desk-intro', 'PATCH', { fields: { fit_reason: '直した理由', kind: 'self' } }));
  ok(intro.status === 200 && intro.text.includes('直した理由'), 'offer text can be edited');
  ok((await call('platform@example.com', 'introductions/desk-intro', 'DELETE', { confirm: false })).status === 400, 'delete without confirmation is refused');
  ok((await call('platform@example.com', 'introductions/desk-intro', 'DELETE', { confirm: true })).status === 200, 'confirmed offer delete works');
  ok(!(await env.DB.prepare('SELECT id FROM introduction_messages WHERE id = ?').bind('desk-imsg').first()), 'offer messages go with the offer');

  const card = await json(await call('platform@example.com', 'business-cards/desk-card', 'PATCH', { fields: { memo: '会った場所' } }));
  ok(card.status === 200 && card.text.includes('会った場所'), 'business card can be edited');
  const profile = await json(await call('platform@example.com', 'members/desk-member', 'PATCH', {
    fields: { company_pr: '紹介文を直した', plan: 'standard', plan_interval: 'year', mail_on_newsletter: 0, stripe_customer_id: 'cus_desk' },
  }));
  ok(profile.status === 200 && profile.text.includes('cus_desk') && profile.text.includes('紹介文を直した'), 'profile, plan, mail and stripe id can be edited');

  const line = await json(await call('platform@example.com', 'line-accounts/desk-member', 'PATCH', { fields: { notify_message: 1, display_name: '新しいライン名' } }));
  ok(line.status === 200 && line.text.includes('新しいライン名'), 'LINE link state can be edited');

  ok((await call('platform@example.com', 'members/test-platform@example.com', 'DELETE', { confirm: true })).status === 400, 'admin cannot delete their own member row');
  ok((await call('platform@example.com', 'members/desk-member', 'DELETE', { confirm: true })).status === 200, 'admin can delete another member');
  ok(!(await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind('desk-member').first()), 'deleted member is gone');
  ok(Boolean(await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind('desk-keep').first()), 'unrelated member stays');
  ok(!(await env.DB.prepare('SELECT id FROM requests WHERE id = ?').bind('desk-request').first()), 'deleted member posts are gone');
  ok(!(await env.DB.prepare('SELECT id FROM direct_messages WHERE id = ?').bind('desk-dm').first()), 'their messages are gone');
  ok((await env.DB.prepare('PRAGMA foreign_key_check').all()).results.length === 0, 'foreign keys still hold');

  setTestAccess('operator@example.com');
  ok((await auditGet()).status === 404, 'venue operators cannot see the audit log');
  setTestAccess('platform@example.com');
  await withAdminRecordAudit({ actorId: 'test-platform@example.com', kind: 'requests', recordId: 'sample-pending', operation: 'delete' }, async () => ({ cleanupPending: 1 }));
  const audit = await json(await auditGet());
  const rows = audit.body.rows as { operation: string; outcome: string; actorId: string }[];
  ok(rows.some(r => r.operation === 'update' && r.outcome === 'succeeded' && r.actorId === 'test-platform@example.com'), 'successful patch is audited');
  ok(rows.some(r => r.operation === 'delete' && r.outcome === 'succeeded'), 'successful deletion is audited');
  ok(rows.some(r => r.operation === 'delete' && r.outcome === 'cleanup_pending'), 'partial attachment cleanup is not recorded as complete');
  ok(rows.some(r => r.operation === 'delete' && r.outcome === 'not_confirmed'), 'rejected deletion does not show success');
  ok(!audit.text.includes('直した本文') && !audit.text.includes(secrets.pushKey) && !audit.text.includes('desk-request'), 'audit excludes content, credentials and raw target IDs');

  await checkRecordConfiguration(call, ok);
  await checkAdminHistoryAnnotations(ok);
  return Response.json({ pass: true, checks });
} };
