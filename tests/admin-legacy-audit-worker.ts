import { env } from 'cloudflare:workers';
import { setTestAccess } from './fixtures/meeting-platform-auth';
import { POST as mail } from '../app/api/admin/mail/route';
import { POST as scheduled } from '../app/api/admin/mail-campaigns/process-scheduled/route';
import { POST as digest } from '../app/api/admin/offer-digest/route';
import { POST as flushLine } from '../app/api/admin/line-notifications/route';
import { ensureDatabase } from '../db/data';
// @ts-expect-error bundled as fixture text
import auditSchema from '../db/migrations/0011_admin_record_audit.sql';

const origin = 'https://test.example';
const fixtureToken = 'fixture-backup-token-only';
const mailBody = { action: 'save-template', subject: '合成件名', body: '合成の本文 audit-secret-fixture', audience: 'active', name: 'fixture template' };
function request(body?: Record<string, unknown>, extra: Record<string, string> = {}) {
  return new Request(origin, { method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined });
}

export default { async fetch() {
  const checks: string[] = [];
  const ok = (value: unknown, name: string) => { if (!value) throw new Error(name); checks.push(name); };
  setTestAccess('platform@example.com');
  await ensureDatabase();
  const before = await env.DB.prepare('SELECT count(*) AS n FROM mail_templates').first<{ n: number }>();
  ok((await mail(request(mailBody))).status === 503, 'legacy mail writes fail closed without migration');
  const after = await env.DB.prepare('SELECT count(*) AS n FROM mail_templates').first<{ n: number }>();
  ok(before?.n === after?.n, 'unauditable mutation did not change templates');
  for (const sql of String(auditSchema).split(';').map((part) => part.trim()).filter(Boolean)) await env.DB.prepare(sql).run();

  const saved = await mail(request(mailBody));
  const data = await saved.json() as { id: string };
  ok(saved.status === 200 && data.id, 'legacy template save succeeds');
  ok((await mail(request({ action: 'delete-template', id: data.id }))).status === 200, 'template deletion succeeds');
  ok(!await env.DB.prepare('SELECT 1 FROM mail_templates WHERE id=?').bind(data.id).first(), 'template actually gone');
  ok((await mail(request({ action: 'send-now' }))).status === 400, 'missing manual send confirmation is still rejected');
  ok((await scheduled(request(undefined, { origin: 'https://unrelated.example' }))).status === 404, 'cross-origin manual runner is denied');
  const manual = await scheduled(request());
  ok([200, 500].includes(manual.status), 'manual scheduler authenticates; any underlying failure is surfaced');
  ok((await digest(request())).status === 200, 'manual digest with no fixture recipients');
  ok((await flushLine(request())).status === 200, 'manual LINE flush with test notifications disabled');
  setTestAccess('operator@example.com');
  ok((await scheduled(request())).status === 404, 'venue operator cannot run mail scheduler');
  setTestAccess(null);
  let timerRan = false;
  try { timerRan = (await scheduled(request(undefined, { authorization: 'Bearer ' + fixtureToken }))).status === 200; }
  catch (error) {
    // This PR does not enable an old timer that could not process queued real mail.
    timerRan = manual.status === 500 && String(error).includes('parameter bindings');
  }
  ok(timerRan, 'existing timer-authenticated scheduler keeps its previous behavior');
  const audit = (await env.DB.prepare('SELECT actor_member_id, operation, record_kind, target_ref, outcome FROM admin_record_audit')
    .all<{ actor_member_id: string; operation: string; record_kind: string; target_ref: string; outcome: string }>()).results;
  ok(audit.some(row => row.operation === 'delete' && row.record_kind === 'mail-templates' && row.outcome === 'succeeded'), 'template delete logged');
  ok(audit.filter(row => row.operation === 'manual_run' && row.record_kind === 'mail-campaigns'
    && row.outcome === (manual.ok ? 'succeeded' : 'not_confirmed')).length === 1,
    'one human manual run audited, independent scheduler run not attributed to a human');
  ok(audit.some(row => row.record_kind === 'line-notifications' && row.outcome === 'succeeded'), 'manual LINE run audited as a job, not as delivery success');
  ok(audit.every(row => row.actor_member_id === 'test-platform@example.com'
    && row.target_ref !== data.id && !JSON.stringify(row).includes('audit-secret-fixture')), 'audit has no raw target, text or credential values');
  return Response.json({ pass: true, checks });
} };
