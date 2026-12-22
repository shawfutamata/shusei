import { env } from 'cloudflare:workers';
import { ensureDatabase, getRequestImage, getRequestVideo, getAdImage, updateRequest, updateAdSlot, updateMemberProfile } from '../db/data';
import { ADMIN_MEDIA_SCHEMA, ADMIN_MEDIA_CLEANUP_SCHEMA } from '../db/admin-media-storage';
import { adminDeleteRequest, adminDeleteAd } from '../db/admin';
import { GET, PUT, DELETE } from '../app/api/admin/records/[kind]/[id]/media/route';
import { DELETE as deleteLedgerRecord } from '../app/api/admin/records/[kind]/[id]/route';
import { setTestAccess } from './fixtures/meeting-platform-auth';

export default { async fetch() {
  const checks: string[] = [];
  const ok = (v: unknown, name: string) => { if (!v) throw new Error(name); checks.push(name); };
  const now = new Date().toISOString();
  await ensureDatabase();
  ok(!await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'admin_media_refs'").first(), 'media migration never runs in application bootstrap');
  const worker = (kind: string, id: string, email: string | null, method: 'GET' | 'PUT' | 'DELETE' = 'GET', query = '', body?: FormData | Record<string, unknown>, headers?: HeadersInit) => {
    setTestAccess(email);
    const request = new Request(`https://test.example/media${query}`, {
      method, headers: { ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
    return { GET, PUT, DELETE }[method](request, { params: Promise.resolve({ kind, id }) });
  };
  const admin = 'platform@example.com';
  const target = 'synthetic-request';
  const video = new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
  const jpg = (marker: number) => new Uint8Array([0xff, 0xd8, 0xff, marker, 0xd9]);
  const put = (name: string, marker: number) => env.AVATARS.put(name, jpg(marker), { httpMetadata: { contentType: 'image/jpeg' } });
  await env.DB.batch([
    env.DB.prepare("INSERT INTO members (id,email,display_name,created_at,avatar_key,avatar_version) VALUES ('synthetic-author','author@example.test','検証会員',?,'member-photos/synthetic-author',11)").bind(now),
    env.DB.prepare("INSERT INTO members (id,email,display_name,created_at) VALUES ('synthetic-partner','partner@example.test','検証協力',?)").bind(now),
    env.DB.prepare("INSERT INTO requests (id,author_id,category,title,description,budget_label,area,deadline,image_version,image_count,video_version,video_type,created_at) VALUES (?,'synthetic-author','project','検証用案件','本文','応相談','東京','2027-01-01',21,3,22,'video/mp4',?)").bind(target, now),
    env.DB.prepare("INSERT INTO introductions (id,request_id,introducer_id,person_name,person_company,relationship,fit_reason,consent_confirmed,created_at) VALUES ('synthetic-offer',?,'synthetic-partner','検証','検証会社','知り合い','検証のみ',1,?)").bind(target, now),
    env.DB.prepare("INSERT INTO introduction_messages (id,introduction_id,sender_id,body,created_at,image_key) VALUES ('synthetic-rmsg','synthetic-offer','synthetic-partner','添付あり',?,'message-images/synthetic-rmsg')").bind(now),
    env.DB.prepare("INSERT INTO ad_slots (id,member_id,month,start_date,end_date,title,image_version,status,created_at) VALUES ('synthetic-ad','synthetic-author','2027-01','2027-01-01','2027-01-31','検証広告',31,'stopped',?)").bind(now),
    env.DB.prepare("INSERT INTO ad_introductions (id,ad_id,introducer_id,person_name,person_company,relationship,fit_reason,created_at) VALUES ('synthetic-adoffer','synthetic-ad','synthetic-partner','検証','検証会社','知り合い','検証のみ',?)").bind(now),
    env.DB.prepare("INSERT INTO ad_introduction_messages (id,ad_introduction_id,sender_id,body,created_at,image_key) VALUES ('synthetic-amsg','synthetic-adoffer','synthetic-partner','添付あり',?,'message-images/synthetic-amsg')").bind(now),
    env.DB.prepare("INSERT INTO direct_messages (id,pair_key,sender_id,recipient_id,body,created_at,image_key) VALUES ('synthetic-dmsg','synthetic-author|synthetic-partner','synthetic-author','synthetic-partner','消さない本文',?,'message-images/synthetic-dmsg')").bind(now),
    env.DB.prepare("INSERT INTO direct_messages (id,pair_key,sender_id,recipient_id,body,created_at,image_key) VALUES ('synthetic-expired','synthetic-author|synthetic-partner','synthetic-author','synthetic-partner','期限切れ','2000-01-01T00:00:00.000Z','message-images/synthetic-expired')"),
  ]);
  for (const folder of ['request-images','request-thumbs']) {
    for (const [i, suffix] of ['', '/1', '/2'].entries()) await put(`${folder}/${target}${suffix}`, 30 + i);
  }
  for (const name of ['member-photos/synthetic-author','ad-images/synthetic-ad','message-images/synthetic-rmsg','message-images/synthetic-amsg','message-images/synthetic-dmsg','message-images/synthetic-expired','message-images/unrelated']) await put(name, 21);
  await env.AVATARS.put(`request-videos/${target}`, video, { httpMetadata: { contentType: 'video/mp4' } });

  type Slot = { id: string; revision: string; expired: boolean };
  async function slot(kind: string, id: string, name: string) {
    const response = await worker(kind, id, admin);
    const data = await response.json() as { slots: Slot[] };
    const found = data.slots?.find((x) => x.id === name);
    if (!found) throw new Error(`fixture missing: ${kind} ${name}`);
    return found;
  }
  function replacement(item: Slot, mime = 'image/jpeg', bytes = jpg(66), thumbnail = false) {
    const form = new FormData();
    form.set('slot', item.id);
    form.set('revision', item.revision);
    form.set('file', new File([bytes], 'synthetic', { type: mime }));
    if (thumbnail) form.set('thumbnail', new File([jpg(67)], 'synthetic.jpg', { type: 'image/jpeg' }));
    return form;
  }

  ok((await worker('requests', target, null)).status === 404, 'anonymous list denied');
  ok((await worker('requests', target, 'operator@example.com', 'GET', '?slot=photo-1')).status === 404, 'non-admin object denied');
  ok((await worker('requests', target, 'member@example.com', 'DELETE', '', { confirm: true })).status === 404, 'ordinary-member mutations denied');
  const first = await slot('requests', target, 'photo-1');
  const image = await worker('requests', target, admin, 'GET', '?slot=photo-1');
  ok(image.status === 200 && image.headers.get('cache-control') === 'private, no-store' && new Uint8Array(await image.arrayBuffer())[3] === 30, 'legacy image served privately');
  ok((await worker('requests', target, admin, 'GET', '?slot=unrelated')).status === 404, 'cannot select unrelated object');
  const range = await worker('requests', target, admin, 'GET', '?slot=video', undefined, { range: 'bytes=-3' });
  ok(range.status === 206 && range.headers.get('content-range') === 'bytes 13-15/16' && (await range.arrayBuffer()).byteLength === 3, 'video seeks are bounded');
  ok((await worker('requests', target, admin, 'GET', '?slot=video', undefined, { range: 'bytes=20-27' })).status === 416, 'invalid video range rejected');

  await env.DB.batch([env.DB.prepare(ADMIN_MEDIA_SCHEMA), env.DB.prepare(ADMIN_MEDIA_CLEANUP_SCHEMA)]);
  ok((await worker('requests', target, admin, 'PUT', '', replacement(first, 'image/jpeg', jpg(65), true))).status === 503, 'without audit schema no content mutation');
  ok(Boolean(await env.AVATARS.head(`request-images/${target}`)), 'failed audit does not touch source');
  await env.DB.prepare(`CREATE TABLE admin_record_audit (
    id TEXT PRIMARY KEY, recorded_at TEXT NOT NULL, finished_at TEXT, actor_member_id TEXT NOT NULL,
    operation TEXT NOT NULL, record_kind TEXT NOT NULL, target_ref TEXT NOT NULL, outcome TEXT NOT NULL)`).run();

  ok((await worker('requests', target, admin, 'PUT', '', replacement(first, 'image/jpeg', new Uint8Array([0, 1, 2]), true))).status === 400, 'spoofed upload denied');
  ok((await worker('requests', target, admin, 'PUT', '', replacement(first, 'image/jpeg', jpg(66), true))).status === 200, 'photo and thumbnail replace');
  const replaced = await getRequestImage(target, 'full');
  const thumb = await getRequestImage(target, 'thumb');
  ok(replaced && new Uint8Array(await replaced.arrayBuffer())[3] === 66, 'member API loads new image generation');
  ok(thumb && new Uint8Array(await thumb.arrayBuffer())[3] === 67, 'member thumbnail loads new generation');
  ok(!await env.AVATARS.head(`request-images/${target}`), 'old image object removed');
  ok((await worker('requests', target, admin, 'DELETE', '', { slot: first.id, revision: first.revision, confirm: true })).status === 409, 'stale media revision cannot delete a new photo');
  const second = await slot('requests', target, 'photo-2');
  ok((await worker('requests', target, admin, 'DELETE', '', { slot: second.id, revision: second.revision })).status === 400, 'individual deletion needs confirmation');
  ok((await worker('requests', target, admin, 'DELETE', '', { slot: second.id, revision: second.revision, confirm: true })).status === 200, 'middle image deleted');
  const next = await getRequestImage(target, 'full', 1);
  ok(next && new Uint8Array(await next.arrayBuffer())[3] === 32, 'later photos retain their sequence without copying objects');
  ok(!await getRequestImage(target, 'full', 2), 'count keeps no broken gallery item');

  const currentVideo = await slot('requests', target, 'video');
  ok((await worker('requests', target, admin, 'PUT', '', replacement(currentVideo, 'video/mp4', video))).status === 200, 'video can be replaced independently');
  ok(Boolean(await getRequestVideo(target)) && !await env.AVATARS.head(`request-videos/${target}`), 'video player uses new generation');
  const latestVideo = await slot('requests', target, 'video');
  ok((await worker('requests', target, admin, 'DELETE', '', { slot: 'video', revision: latestVideo.revision, confirm: true })).status === 200 && !await getRequestVideo(target), 'video alone deleted');
  const expired = await slot('direct-messages', 'synthetic-expired', 'image');
  ok(expired.expired && (await worker('direct-messages', 'synthetic-expired', admin, 'GET', '?slot=image')).status === 404, 'expired message image never previewed');
  const message = await slot('direct-messages', 'synthetic-dmsg', 'image');
  ok((await worker('direct-messages', 'synthetic-dmsg', admin, 'DELETE', '', { slot: 'image', revision: message.revision, confirm: true })).status === 200, 'DM image individual deletion');
  const body = await env.DB.prepare("SELECT body, image_key AS key FROM direct_messages WHERE id = 'synthetic-dmsg'").first<{ body: string; key: string }>();
  ok(body?.body === '消さない本文' && body.key === '' && !await env.AVATARS.head('message-images/synthetic-dmsg'), 'DM text and record survive');
  const avatar = await slot('members', 'synthetic-author', 'image');
  ok((await worker('members', 'synthetic-author', admin, 'PUT', '', replacement(avatar))).status === 200, 'avatar replaced');
  const ad = await slot('ad-slots', 'synthetic-ad', 'image');
  ok((await worker('ad-slots', 'synthetic-ad', admin, 'PUT', '', replacement(ad))).status === 200 && Boolean(await getAdImage('synthetic-ad')), 'ad image replaced and remains readable');

  const session = { userId: 'synthetic-author', email: 'author@example.test', displayName: '検証会員', fullName: null };
  const uploaded = { bytes: jpg(88).buffer, contentType: 'image/jpeg' };
  const previousGallery = await getRequestImage(target, 'full');
  await updateRequest(session, target, {
    category: 'project', title: '会員の修正', description: '本文', budgetLabel: '応相談', budgetBand: 'negotiable',
    area: '東京', industryTags: [], deadline: '2027-01-01', status: 'open', images: [{ thumb: uploaded, full: uploaded }],
  });
  const updatedGallery = await getRequestImage(target, 'full');
  ok(updatedGallery && new Uint8Array(await updatedGallery.arrayBuffer())[3] === 88
    && previousGallery && !await env.AVATARS.head(previousGallery.key), 'ordinary request edits replace the managed generation safely');

  const previousAd = await getAdImage('synthetic-ad');
  await env.DB.prepare("UPDATE ad_slots SET status = 'active' WHERE id = 'synthetic-ad'").run();
  await updateAdSlot(session.userId, 'synthetic-ad', { title: '会員の広告修正', description: '', linkUrl: '', image: uploaded });
  const updatedAd = await getAdImage('synthetic-ad');
  ok(updatedAd && new Uint8Array(await updatedAd.arrayBuffer())[3] === 88
    && previousAd && !await env.AVATARS.head(previousAd.key), 'ordinary ad edits replace the managed generation safely');
  await env.DB.prepare("UPDATE ad_slots SET status = 'stopped' WHERE id = 'synthetic-ad'").run();

  const defaultProfile = { displayName: '検証会員', nameKana: 'けんしょう', company: '検証会社', companyKana: '', venue: '', positionTitle: '',
    businessArea: '', industries: [], notifyIndustries: [], annualRevenueBand: '', facebookUrl: '', companyPr: '' };
  const beforeProfile = await slot('members', 'synthetic-author', 'image');
  await updateMemberProfile(session, defaultProfile);
  const afterProfile = await slot('members', 'synthetic-author', 'image');
  ok(beforeProfile.revision === afterProfile.revision, 'editing other profile fields preserves managed photo');
  await updateMemberProfile(session, { ...defaultProfile, avatar: uploaded });
  const avatarResponse = await worker('members', 'synthetic-author', admin, 'GET', '?slot=image');
  ok(new Uint8Array(await avatarResponse.arrayBuffer())[3] === 88, 'ordinary profile edit replaces managed avatar');

  // Clone the offer fixtures under different IDs to test the two direct ledger deletion paths.
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO introductions (id,request_id,introducer_id,person_name,person_company,relationship,fit_reason,consent_confirmed,created_at)
      SELECT 'direct-offer',request_id,introducer_id,person_name,person_company,relationship,fit_reason,consent_confirmed,created_at FROM introductions WHERE id='synthetic-offer'`),
    env.DB.prepare(`INSERT INTO introduction_messages (id,introduction_id,sender_id,body,created_at,image_key)
      SELECT 'direct-rmsg','direct-offer',sender_id,body,created_at,'message-images/direct-rmsg' FROM introduction_messages WHERE id='synthetic-rmsg'`),
    env.DB.prepare(`INSERT INTO ad_introductions (id,ad_id,introducer_id,person_name,person_company,relationship,fit_reason,created_at)
      SELECT 'direct-adoffer',ad_id,introducer_id,person_name,person_company,relationship,fit_reason,created_at FROM ad_introductions WHERE id='synthetic-adoffer'`),
    env.DB.prepare(`INSERT INTO ad_introduction_messages (id,ad_introduction_id,sender_id,body,created_at,image_key)
      SELECT 'direct-amsg','direct-adoffer',sender_id,body,created_at,'message-images/direct-amsg' FROM ad_introduction_messages WHERE id='synthetic-amsg'`),
  ]);
  for (const [kind, id, image] of [
    ['introductions', 'direct-offer', 'message-images/direct-rmsg'],
    ['ad-introductions', 'direct-adoffer', 'message-images/direct-amsg'],
  ]) {
    await env.AVATARS.put(image, 'synthetic image fixture');
    setTestAccess(admin);
    const response = await deleteLedgerRecord(new Request('https://test.example/record', {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }),
    }), { params: Promise.resolve({ kind, id }) });
    ok(response.status === 200 && !await env.AVATARS.head(image), `direct ledger deletion also removes ${kind} attachment`);
  }
  const requestResult = await adminDeleteRequest(target);
  ok(requestResult.cleanupPending === 0 && !await env.AVATARS.head('message-images/synthetic-rmsg') && !await getRequestImage(target, 'full'), 'request parent removes related assets');
  const adResult = await adminDeleteAd('synthetic-ad');
  ok(adResult.cleanupPending === 0 && !await env.AVATARS.head('message-images/synthetic-amsg') && !await getAdImage('synthetic-ad'), 'ad parent removes related assets');
  ok(Boolean(await env.AVATARS.head('message-images/unrelated')), 'unrelated R2 object untouched');
  const entries = await env.DB.prepare("SELECT operation, target_ref AS target, outcome FROM admin_record_audit").all<{ operation: string; target: string; outcome: string }>();
  ok(entries.results.some((x) => x.operation === 'media_replace' && x.outcome === 'succeeded') && entries.results.some((x) => x.operation === 'media_delete' && x.outcome === 'succeeded') && entries.results.every((x) => !x.target.includes('synthetic')), 'audit keeps metadata without raw record IDs or file names');
  ok((await env.DB.prepare('PRAGMA foreign_key_check').all()).results.length === 0, 'foreign keys stay valid');

  return Response.json({ pass: true, checks });
} };
