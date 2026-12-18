import { env } from 'cloudflare:workers';
import { setTestAccess } from './fixtures/meeting-platform-auth';
import { seedAdminRecordSchema } from './fixtures/admin-record-schema';
import { hashMobileSecret } from '../db/data';
import { GET, POST } from '../app/api/mobile/request-preferences/route';
import { DELETE, GET as adminGet, PATCH } from '../app/api/admin/members/[id]/request-preferences/route';
// @ts-expect-error bundled as fixture text by the test runner
import migration from '../db/migrations/0014_member_request_preferences.sql';
// @ts-expect-error bundled as fixture text by the test runner
import audit from '../db/migrations/0011_admin_record_audit.sql';

let bearer = '';
export async function getMobileBearerToken() { return bearer; }

export default { async fetch() {
  const checks: string[] = [];
  const ok = (value: unknown, label: string) => { if (!value) throw new Error(label); checks.push(label); };
  const now = '2026-01-01T00:00:00.000Z';
  const a = 'fixture-alice', b = 'fixture-bob', c = 'fixture-canceled';
  const token = (id: string) => `fixture-member-preferences-token-${id}`;
  const apply = async (source: string) => {
    for (const query of source.replace(/^--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(query).run();
  };
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const mobile = async (id: string, owner: string, values?: Record<string, unknown>, device = '') => {
    bearer = id ? token(id + device) : '';
    const request = new Request(`https://test.example/preferences?owner=${encodeURIComponent(owner)}`, values
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...values, ownerId: owner }) } : undefined);
    const response = values ? await POST(request) : await GET(request);
    return { status: response.status, body: await response.json() as { available?: boolean; enabled?: boolean; revision?: number; favoriteIds?: string[]; viewedIds?: string[] }, cache: response.headers.get('Cache-Control') };
  };
  const admin = async (actor: string | null, id: string, method: 'GET' | 'PATCH' | 'DELETE' = 'GET', values?: Record<string, unknown>) => {
    setTestAccess(actor);
    const request = new Request('https://test.example/admin', { method,
      headers: { 'content-type': 'application/json' }, body: values ? JSON.stringify(values) : undefined });
    const context = params(id);
    return method === 'GET' ? adminGet(request, context) : method === 'PATCH' ? PATCH(request, context) : DELETE(request, context);
  };
  await seedAdminRecordSchema();
  for (const id of [a, b, c]) {
    await env.DB.prepare('INSERT INTO members (id,email,display_name,membership_status,membership_source,created_at) VALUES (?,?,?,?,?,?)')
      .bind(id, `${id}@fixture.test`, id, id === c ? 'canceled' : 'active', 'direct_contract', now).run();
    await env.DB.prepare('INSERT INTO mobile_sessions (token_hash,member_id,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?)')
      .bind(await hashMobileSecret(token(id)), id, '2099-01-01T00:00:00.000Z', now, now).run();
  }
  await env.DB.prepare('INSERT INTO mobile_sessions (token_hash,member_id,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?)')
    .bind(await hashMobileSecret(token(a + '-device-b')), a, '2099-01-01T00:00:00.000Z', now, now).run();
  const requests = ['req-one', 'req-two', 'req-three'];
  for (const id of requests) {
    await env.DB.prepare('INSERT INTO requests (id,author_id,category,title,description,budget_label,area,deadline,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, b, 'project', `架空の案件 ${id}`, '例', '', '', '2099-01-01', now).run();
  }

  const missing = await mobile(a, a);
  ok(missing.status === 200 && missing.body.available === false && missing.cache === 'private, no-store', 'migration missing response is off and non-cacheable');
  ok(!await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name='member_request_preferences'").first(), 'GET did not initialize migration');
  await apply(String(migration));
  if (env.REQUEST_PREFERENCES_SYNC_ENABLED !== '1') {
    ok((await mobile(a, a)).body.available === false, 'server flag defaults off after migration');
    ok((await mobile(a, a, { action: 'enable', revision: 0, favoriteIds: ['req-one'], viewedIds: [] })).status === 409, 'flag off refuses consent data');
    ok(!await env.DB.prepare('SELECT 1 FROM member_request_preferences').first(), 'no write while flag off');
    return Response.json({ checks });
  }
  ok((await mobile('', a)).status === 401, 'anonymous route rejected');
  ok((await mobile(b, a)).status === 403, 'second member cannot read owner data');
  ok((await mobile(b, a, { action: 'enable', revision: 0, favoriteIds: ['req-one'], viewedIds: [] })).status === 403, 'second member cannot import into first account');
  ok((await mobile(c, c)).status === 403, 'canceled member cannot read');
  ok((await mobile(a, a, { action: 'favorite', requestId: 'req-one', revision: 0, saved: true })).status === 409, 'explicit consent required');
  ok((await mobile(a, a, { action: 'enable', revision: 0, favoriteIds: Array(41).fill('req-one'), viewedIds: [] })).status === 400, 'import rejects unbounded arrays');
  const first = await mobile(a, a, { action: 'enable', revision: 0, favoriteIds: ['req-one', 'unknown', 'req-one'], viewedIds: ['req-two'] });
  ok(first.status === 200 && first.body.favoriteIds?.join(',') === 'req-one' && first.body.viewedIds?.join(',') === 'req-two', 'first import only eligible known ids, deduped');
  ok((await mobile(b, b)).body.favoriteIds?.length === 0, 'other account remains untouched');
  ok((await admin('ordinary@example.com', a)).status === 404, 'non-admin cannot open panel');
  const adminBody = await (await admin('platform@example.com', a)).json() as { firstEnabledAt: string; preferences: Record<string, unknown> };
  ok(typeof adminBody.firstEnabledAt === 'string' && !('viewedAt' in adminBody.preferences), 'initial migration time is separate from unknown individual view times');
  const replacement = { list: 'viewedIds', requestId: 'req-two', replacementId: 'req-three', revision: 1 };
  ok((await admin('platform@example.com', a, 'PATCH', replacement)).status === 503, 'audit missing fails closed');
  await apply(String(audit));
  ok((await admin('platform@example.com', a, 'PATCH', replacement)).ok, 'admin can replace scoped history item');
  ok((await mobile(a, a)).body.viewedIds?.join(',') === 'req-three', 'member sees admin correction on next read');
  ok((await admin('platform@example.com', a, 'DELETE', { list: 'favoriteIds', requestId: 'req-one', revision: 2 })).status === 400, 'delete requires confirmation');
  ok((await admin('platform@example.com', a, 'DELETE', { list: 'favoriteIds', requestId: 'req-one', revision: 2, confirm: true })).ok, 'admin deletes one favorite');
  ok((await mobile(a, a, { action: 'favorite', requestId: 'req-one', revision: 2, saved: true }, '-device-b')).status === 409, 'stale device update cannot undo deletion');
  ok((await mobile(a, a, { action: 'enable', revision: 0, favoriteIds: ['req-one'], viewedIds: [] }, '-device-b')).status === 409, 'stale opt-in from second device cannot import again');
  ok((await mobile(a, a)).body.favoriteIds?.length === 0, 'passive sync preserves deletion');
  ok((await mobile(a, a, { action: 'favorite', requestId: 'unknown', revision: 3, saved: true })).status === 404, 'cannot add an unknown request to live lists');
  const set = await mobile(a, a, { action: 'favorite', requestId: 'req-two', revision: 3, saved: true });
  ok(set.status === 200 && set.body.favoriteIds?.join(',') === 'req-two', 'authenticated member can add eligible favorite');
  await env.DB.prepare("DELETE FROM requests WHERE id='req-two'").run();
  ok((await mobile(a, a)).body.favoriteIds?.length === 0, 'removed request does not appear');
  const auditRows = await env.DB.prepare('SELECT operation, target_ref, outcome FROM admin_record_audit').all<{ operation: string; target_ref: string; outcome: string }>();
  ok(auditRows.results.length === 2 && auditRows.results.every((row) => row.outcome === 'succeeded' && /^[0-9a-f]{24}$/.test(row.target_ref)), 'auditing hashes targets rather than recording actual history');
  ok((await mobile(a, a, { action: 'disable', revision: 4 })).body.enabled === false, 'member can withdraw consent');
  const resumed = await mobile(a, a, { action: 'enable', revision: 5, favoriteIds: ['req-one'], viewedIds: ['req-three'] });
  ok(resumed.status === 200 && resumed.body.favoriteIds?.length === 0 && resumed.body.viewedIds?.length === 0, 're-enable never imports the old device snapshot');
  ok((await env.DB.prepare('SELECT last_seen_at AS value FROM mobile_sessions WHERE member_id=?').bind(a).first<{ value: string }>())?.value === now, 'preference reads never touch the session');
  await env.DB.prepare('DELETE FROM mobile_sessions WHERE member_id=?').bind(a).run();
  await env.DB.prepare('DELETE FROM members WHERE id=?').bind(a).run();
  ok(!await env.DB.prepare('SELECT 1 FROM member_request_preferences WHERE member_id=?').bind(a).first(), 'account deletion cascades to preference row');
  return Response.json({ checks });
} };
