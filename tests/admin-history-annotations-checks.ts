import { env } from 'cloudflare:workers';
import { setTestAccess } from './fixtures/meeting-platform-auth';
import { GET, POST } from '../app/api/admin/records/[kind]/[id]/history/route';
import { listRecords } from '../db/admin-records';
import { adminHistorySourceValues } from '../db/admin-history-refs';
// @ts-expect-error bundled as fixture text by the test runner
import migration from '../db/migrations/0013_admin_history_annotations.sql';

export async function checkAdminHistoryAnnotations(ok: (value: unknown, name: string) => void) {
  async function call(kind: string, id: string, method: 'GET' | 'POST' = 'GET', input?: unknown, email = 'platform@example.com', origin = 'https://test.example') {
    setTestAccess(email);
    const route = `https://test.example/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/history`;
    const request = new Request(route, { method, headers: { 'content-type': 'application/json', origin },
      body: method === 'POST' ? JSON.stringify(input) : undefined });
    const context = { params: Promise.resolve({ kind, id: encodeURIComponent(id) }) };
    return method === 'POST' ? POST(request, context) : GET(request, context);
  }
  type Read = { available:boolean; ref:string; hidden:boolean; rows: { action: string; actorId: string; reason: string; correction: string }[] };
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO mail_campaigns (id,subject,body,status,created_at,updated_at,sent_at) VALUES
      ('ann-mail','元件名','送信済みの本文','sent',?1,?1,?1),('ann-live','準備','待機中','scheduled',?1,?1,'')`).bind(now),
    env.DB.prepare(`INSERT INTO mail_campaign_recipients (id,campaign_id,member_id,email,status,sent_at) VALUES
      ('ann-recipient','ann-mail','desk-keep','example@example.test','sent',?)`).bind(now),
    env.DB.prepare(`INSERT INTO line_notification_outbox(event_key,member_id,provider_id,line_user_id,consent_version,kind,message_text,retry_key,status,available_at,created_at)
      VALUES ('ann-line','desk-keep','','','','message','LINEの原文','ann-private-retry-key','accepted',0,?), ('pending-line','desk-keep','','','','message','待機','pending-retry-key','pending',0,?)`).bind(Date.now(), Date.now()),
    env.DB.prepare(`INSERT INTO line_webhook_events(event_id,received_at) VALUES ('ann-event',?)`).bind(Date.now()),
    env.DB.prepare(`INSERT INTO line_test_budget(test_id,owner_member_id,linked_at,authorization_revision,closed,retry1,retry2)
      VALUES ('ann-budget','desk-keep','','',1,'trial-private-x','trial-private-y')`),
    env.DB.prepare(`INSERT INTO gacha_days(member_id,day,campaign_key,prize_key,drawn_at) VALUES ('desk-keep','2026-01-07','ann-draw','ann-prize',?)`).bind(now),
    env.DB.prepare(`INSERT INTO member_days(member_id,day) VALUES ('desk-keep','2026-01-07')`),
    env.DB.prepare(`INSERT INTO thread_reads(member_id,thread_key,last_read_at) VALUES ('desk-keep','ann-thread',?)`).bind(now),
    env.DB.prepare(`INSERT INTO meeting_analysis_archives(event_id,started_at,answer_id,candidates)
      VALUES ('ann-analysis',1,'ann-answer','[]')`),
  ]);

  const unconfigured = await call('mail-campaigns', 'ann-mail');
  const empty = await unconfigured.json() as Read;
  ok(unconfigured.status === 200 && !empty.available, 'history read gracefully reports a missing migration');
  const form = { action:'correct', ref:empty.ref, reason:'運営上の訂正', correction:'追記する内容' };
  ok((await call('mail-campaigns', 'ann-mail', 'POST', form)).status === 503, 'missing append-only migration denies writes');
  ok(!(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name='admin_history_annotations'").first()), 'history GET/POST never initialize schema');
  for (const sql of String(migration).split('-- @admin-history-statement').map(statement => statement.trim()).filter(Boolean)) {
    await env.DB.prepare(sql).run();
  }

  const sources = ['mail_campaigns', 'mail_campaign_recipients', 'line_notification_outbox', 'line_webhook_events', 'line_test_budget',
    'gacha_days', 'member_days', 'thread_reads', 'meeting_analysis_archives'];
  const snapshot = async () => JSON.stringify(await Promise.all(sources.map(async table => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results)));
  const before = await snapshot();

  ok((await call('mail-campaigns', 'ann-mail', 'POST', form, 'other@example.test')).status === 404, 'ordinary user cannot append annotations');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', form, 'platform@example.com', 'https://other.example')).status === 403, 'cross-origin annotations are refused');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { ...form, reason: ' ' })).status === 400, 'a reason is required');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { ...form, correction: '' })).status === 400, 'the correction text is required');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { ...form, status: 'scheduled' })).status === 400, 'annotations cannot change operational attributes');
  ok((await call('mail-campaigns', 'ann-live')).status === 409, 'scheduled campaign is not a finalized record');
  ok((await call('line-notifications', 'pending-line')).status === 409, 'pending LINE notice is not a finalized record');
  ok((await call('mobile-sessions', 'not-a-session')).status === 404, 'authentication secrets and sessions are not an annotation source');
  ok(!adminHistorySourceValues('ad-daily', { ad_id: 'ann-ad', date: '9999-01-01' }), 'current and future analytics days do not have a correction target');

  ok((await call('mail-campaigns', 'ann-mail', 'POST', form)).status === 201, 'correction is appended');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { action:'hide', ref:empty.ref, reason:'管理台帳上の整理' })).status === 201, 'hide is appended');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { action:'hide', ref:empty.ref, reason:'同じ操作の再送' })).status === 409, 'duplicate transition is refused atomically');
  const row = (await listRecords('mail-campaigns')).rows.find(item => item.id === 'ann-mail');
  ok(row?.history?.hidden && row?.history?.corrected, 'list marks both visibility and correction without replacing the source body');
  ok(row?.body === '送信済みの本文', 'list source body stays unchanged');
  const read = await (await call('mail-campaigns', 'ann-mail')).json() as Read;
  ok(read.hidden && read.rows.length === 2 && read.rows[0].action === 'hide' && read.rows[1].action === 'correct'
    && !!read.rows[1].actorId && read.rows[1].reason === form.reason && read.rows[1].correction === form.correction, 'history contains immutable correction, trail and admin metadata');
  ok((await call('mail-campaigns', 'ann-mail', 'POST', { action:'restore', ref:empty.ref, reason:'確認のため再表示' })).status === 201, 'restoring adds a new event');
  const restored = (await listRecords('mail-campaigns')).rows.find(item => item.id === 'ann-mail');
  ok(!restored?.history?.hidden && restored?.history?.corrected, 'list restore does not lose preceding correction');

  const foreign = await (await call('mail-recipients', 'ann-recipient')).json() as Read;
  ok(foreign.available && (await call('mail-recipients', 'ann-recipient', 'POST', form)).status === 409, 'reference cannot be reused across records');
  ok((await call('mail-recipients', 'ann-recipient', 'POST', { ...form, ref:foreign.ref })).status === 201, 'completed email delivery can be annotated');

  for (const [kind, existingId] of [['line-notifications','ann-line'], ['line-webhook-events','ann-event'], ['line-test-budget','ann-budget'],
    ['gacha-days',''], ['member-days',''], ['thread-reads',''], ['meeting-analysis-archives','']]) {
    const id = existingId || (await listRecords(kind)).rows[0]?.id;
    const response = await call(kind, id);
    const read = await response.json() as Read;
    ok(response.status === 200 && read.available && (await call(kind, id, 'POST', { ...form, ref:read.ref })).status === 201, `${kind} may be corrected without source writes`);
  }
  const lineList = JSON.stringify(await listRecords('line-notifications'));
  const trialList = JSON.stringify(await listRecords('line-test-budget'));
  ok(!lineList.includes('private-retry-key') && !lineList.includes('pending-retry-key') && !trialList.includes('trial-private-'), 'private delivery retry identifiers are excluded from record lists');
  ok(await snapshot() === before, 'all source rows are byte-for-byte unchanged after correction, hiding and restoration');

  const reject = (sql: string) => env.DB.prepare(sql).run().then(() => false, () => true);
  ok(await reject("UPDATE admin_history_annotations SET reason='上書き' WHERE seq=1"), 'the database blocks in-place history updates');
  ok(await reject("DELETE FROM admin_history_annotations WHERE seq=1"), 'the database blocks deletion of audit entries');
}
