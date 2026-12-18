import { env } from 'cloudflare:workers';

type Call = (email: string | null, path: string, method?: 'GET' | 'PATCH' | 'DELETE' | 'POST', body?: unknown) => Promise<Response>;

export async function checkRecordConfiguration(call: Call, ok: (value: unknown, name: string) => void) {
  const admin = 'platform@example.com';
  const date = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO meeting_venues (id,name,created_at) VALUES ('empty-config','会場空き',?), ('used-config','会場利用中',?)").bind(date, date),
    env.DB.prepare("INSERT INTO meeting_operators (email,venue_id,created_at) VALUES ('operator-before@example.test','used-config',?)").bind(date),
    env.DB.prepare("INSERT INTO meeting_events(id,title,venue,closes_at,created_at) VALUES ('event-config','設定テスト','会場利用中',?,?)").bind(date + 60000, date),
    env.DB.prepare("INSERT INTO meeting_event_venues(event_id,venue_id) VALUES ('event-config','used-config')"),
    env.DB.prepare("INSERT INTO meeting_qr_settings(meeting_id,tables) VALUES ('event-config',8)"),
    env.DB.prepare("INSERT INTO meeting_preparations(source_key,schedule) VALUES ('hirunomeguro:future','{}')"),
    env.DB.prepare("INSERT INTO meeting_automation_settings(id,enabled,connection) VALUES (1,1,'FIXTURE-PRIVATE-CONNECTION') ON CONFLICT(id) DO UPDATE SET enabled=1,connection=excluded.connection"),
    env.DB.prepare("INSERT INTO meeting_venue_automation(venue_id) VALUES('used-config')"),
    env.DB.prepare("INSERT INTO meeting_network_cache(event_id,member_id,fingerprint,status,expires_at) VALUES ('event-config','member-config','FIXTURE-PRIVATE-FINGERPRINT','ready',?)").bind(date + 120000),
    env.DB.prepare("INSERT INTO mail_campaigns (id,subject,body,status,created_at,updated_at) VALUES ('sent-config','元の件名','元本文','sent',?,?),('draft-config','下書き','本文','draft',?,?)").bind(new Date(date).toISOString(), new Date(date).toISOString(), new Date(date).toISOString(), new Date(date).toISOString()),
  ]);
  const update = (path: string, fields: Record<string, unknown>) => call(admin, path, 'PATCH', { fields });
  const delete_ = (path: string) => call(admin, path, 'DELETE', { confirm: true });

  ok((await update('meeting-venues/empty-config', { name: '修正会場', start_time: '13:15' })).status === 200, 'allowlisted venue settings can be edited');
  ok((await update('meeting-venues/empty-config', { start_time: '25:15' })).status === 400, 'invalid venue time rejected');
  ok((await update('meeting-venues/hirunomeguro', { website: 'https://other.example.test/' })).status === 400, 'automatic venue connection target cannot be overwritten');
  ok((await delete_('meeting-venues/hirunomeguro')).status === 400, 'default venue cannot be deleted');
  ok((await delete_('meeting-venues/used-config')).status === 400, 'linked venue cannot be deleted');
  ok((await delete_('meeting-venues/empty-config')).status === 200, 'unused venue can be deleted');

  const list = await (await call(admin, 'meeting-operators')).json() as { rows: { id: string; title: string }[] };
  const operatorId = list.rows.find(row => row.title === 'operator-before@example.test')?.id;
  ok(operatorId?.startsWith('op:'), 'operator identity in the UI is an opaque versioned row reference');
  ok((await call('operator-before@example.test', `meeting-operators/${operatorId}`, 'PATCH', { fields: { email: 'no@example.test' } })).status === 404, 'venue-only operator cannot transfer permissions');
  ok((await update(`meeting-operators/${operatorId}`, { venue_id: 'hirunomeguro' })).status === 400, 'operator venue cannot be changed');
  const correction = await update(`meeting-operators/${operatorId}`, { email: 'Operator-After@example.test' });
  ok(correction.status === 200, 'operator email can be corrected within its assigned venue');
  const updatedId = (await correction.json() as { id: string }).id;
  ok(updatedId !== operatorId && (await delete_(`meeting-operators/${operatorId}`)).status === 404, 'old dialog cannot revoke a transferred assignment');
  const operator = await env.DB.prepare('SELECT rowid,email,venue_id AS venue FROM meeting_operators WHERE email=?').bind('operator-after@example.test').first<{ rowid: number; email: string; venue: string }>();
  ok(operator?.venue === 'used-config', 'operator correction leaves the exact venue unchanged');
  ok((await delete_(`meeting-operators/${updatedId}`)).status === 200, 'assignment can be removed by platform admin');
  await env.DB.prepare("INSERT INTO meeting_operators(rowid,email,venue_id,created_at) VALUES(?,'replacement@example.test','used-config',?)").bind(operator!.rowid, date + 99999).run();
  ok((await delete_(`meeting-operators/${updatedId}`)).status === 404, 'stale assignment does not remove a replacement row');

  ok((await update('meeting-qr/event-config', { tables: 61 })).status === 400, 'QR table count is validated');
  ok((await update('meeting-qr/event-config', { tables: 16 })).status === 200, 'QR table count override can be edited');
  ok((await delete_('meeting-qr/event-config')).status === 200, 'QR table count override can be reset');
  ok(Boolean(await env.DB.prepare('SELECT id FROM meeting_events WHERE id=?').bind('event-config').first()), 'reset keeps the related event');

  const settings = await call(admin, 'meeting-automation/1');
  ok(!(await settings.text()).includes('FIXTURE-PRIVATE-CONNECTION'), 'connection stays off the admin detail');
  ok((await update('meeting-automation/1', { minutes: 181 })).status === 400, 'automation deadline is validated');
  ok((await update('meeting-automation/1', { minutes: 25, tables: 12 })).status === 200, 'automation settings can be edited without touching credentials');
  ok((await delete_('meeting-automation/1')).status === 200, 'automation can be stopped and reset');
  const reset = await env.DB.prepare('SELECT enabled,minutes,tables,connection FROM meeting_automation_settings WHERE id=1').first<{ enabled:number; minutes:number; tables:number; connection:string }>();
  ok(reset?.enabled === 0 && reset.minutes === 15 && reset.tables === 8 && reset.connection === '', 'reset cannot implicitly restore enabled automation');
  ok((await update('meeting-venue-automation/used-config', { enabled: 1 })).status === 400, 'table settings cannot enable connection for other venues');
  ok((await update('meeting-venue-automation/used-config', { tables: 14 })).status === 200, 'manual venue fallback can be edited');
  ok((await delete_('meeting-venue-automation/used-config')).status === 200, 'unused manual venue fallback can be reset');

  ok((await delete_('meeting-preparations/hirunomeguro%3Afuture')).status === 400, 'prepared date cannot be removed from the dedupe ledger');
  const cancel = await call(admin, 'meeting-preparations/hirunomeguro%3Afuture', 'POST', { action: 'invalidate', confirm: true });
  ok(cancel.status === 200 && (await cancel.text()).includes('cancelled'), 'unscheduled/unlinked preparation can be cancelled without losing its marker');

  const cache = await (await call(admin, 'meeting-network-cache')).json() as { rows: { id: string }[] };
  const cacheId = `meeting-network-cache/${cache.rows[0].id}`;
  ok((await update(cacheId, { matches: '[]' })).status === 400, 'computed results cannot be rewritten');
  ok((await update(cacheId, { expires_at: date + 240000 })).status === 400, 'cache expiry cannot be extended');
  ok((await update(cacheId, { expires_at: 0 })).status === 200, 'temporary cache expiry can be shortened');

  ok((await update('mail-campaigns/sent-config', { subject: '上書き不可' })).status === 400, 'sent campaign subject cannot be rewritten');
  ok((await delete_('mail-campaigns/sent-config')).status === 400, 'sent campaign cannot be deleted');
  ok((await update('mail-campaigns/draft-config', { subject: '下書きの修正' })).status === 200, 'unsent campaign draft can be edited');
  ok((await delete_('mail-campaigns/draft-config')).status === 200, 'unsent campaign draft can be deleted');

  const catalog = await (await call(admin, '')).json() as { kinds: {key:string;canEdit:boolean;canDelete:boolean}[] };
  for (const key of ['mail-recipients', 'line-webhook-events', 'line-one-notice', 'line-test-budget', 'owner-mail-test', 'gacha-days', 'meeting-limits']) {
    const info = catalog.kinds.find(kind => kind.key === key);
    ok(info && !info.canEdit && !info.canDelete, `${key} protected from writes and deletion`);
  }
}
