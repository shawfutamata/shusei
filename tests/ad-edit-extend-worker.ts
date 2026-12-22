import { env } from 'cloudflare:workers';
import { ensureDatabase, extendAdSlot, listActiveAds, previewAdExtend, shiftDate, updateAdSlot } from '../db/data';

const worker = { async fetch() {
  const checks: string[] = [];
  const ok = (value: unknown, name: string) => { if (!value) throw new Error(name); checks.push(name); };
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  await ensureDatabase();

  await env.DB.batch([
    env.DB.prepare("INSERT INTO members (id,email,display_name,created_at) VALUES ('owner','owner@example.test','出稿者',?)").bind(now),
    env.DB.prepare("INSERT INTO members (id,email,display_name,created_at) VALUES ('other','other@example.test','別の会員',?)").bind(now),
    env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at, placement, industry, title, description, link_url)
      VALUES ('own-ad', 'owner', ?, ?, ?, 'active', ?, 'banner', '', '旧タイトル', '旧説明', 'https://example.com')`)
      .bind(today.slice(0, 7), today, shiftDate(today, 2), now),
    env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at, placement, industry, title, description, link_url)
      VALUES ('ended-ad', 'owner', ?, ?, ?, 'active', ?, 'banner', '建設・不動産', '終了した広告', '旧説明', 'https://example.com')`)
      .bind(today.slice(0, 7), shiftDate(today, -10), shiftDate(today, -1), now),
    env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at, placement, title)
      VALUES ('stopped-ad', 'owner', ?, ?, ?, 'stopped', ?, 'banner', '停止した広告')`)
      .bind(today.slice(0, 7), today, shiftDate(today, 2), now),
    env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at, placement, title, deleted_at)
      VALUES ('deleted-ad', 'owner', ?, ?, ?, 'stopped', ?, 'banner', '削除した広告', ?)`)
      .bind(today.slice(0, 7), shiftDate(today, -10), shiftDate(today, -1), now, now),
    env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at, placement, title)
      VALUES ('empty-end-ad', 'owner', ?, ?, '', 'active', ?, 'banner', '終了日なし')`)
      .bind(today.slice(0, 7), today, now),
  ]);

  await updateAdSlot('owner', 'own-ad', { title: '新しいタイトル', description: '新しい説明', linkUrl: 'example.jp', industry: '建設・不動産' });
  const edited = await env.DB.prepare('SELECT title, description, link_url AS linkUrl, industry FROM ad_slots WHERE id = ?')
    .bind('own-ad').first<{ title: string; description: string; linkUrl: string; industry: string }>();
  ok(edited?.title === '新しいタイトル' && edited.description === '新しい説明' && edited.industry === '建設・不動産', 'owner can edit running ad content');
  ok(edited?.linkUrl.startsWith('https://example.jp'), 'link is normalized on edit');

  let blocked = false;
  try { await updateAdSlot('other', 'own-ad', { title: '乗っ取り', description: '', linkUrl: '' }); }
  catch { blocked = true; }
  ok(blocked, 'other member cannot edit someone else ad');
  const unchanged = await env.DB.prepare('SELECT title FROM ad_slots WHERE id = ?').bind('own-ad').first<{ title: string }>();
  ok(unchanged?.title === '新しいタイトル', 'foreign edit does not change the row');

  await updateAdSlot('owner', 'ended-ad', { title: '終了後の見出し', description: '終了後の説明', linkUrl: 'ended.example.jp', industry: '飲食・食品' });
  const endedEdited = await env.DB.prepare('SELECT title, description, link_url AS linkUrl, industry, start_date AS startDate, end_date AS endDate, status FROM ad_slots WHERE id = ?')
    .bind('ended-ad').first<{ title: string; description: string; linkUrl: string; industry: string; startDate: string; endDate: string; status: string }>();
  ok(endedEdited?.title === '終了後の見出し' && endedEdited.description === '終了後の説明' && endedEdited.industry === '飲食・食品', 'owner can edit ended ad content');
  ok(endedEdited?.linkUrl.startsWith('https://ended.example.jp'), 'ended ad link is normalized on edit');
  ok(endedEdited?.startDate === shiftDate(today, -10) && endedEdited.endDate === shiftDate(today, -1) && endedEdited.status === 'active', 'editing an ended ad does not resume listing dates or status');
  const live = await listActiveAds('owner', 'banner');
  ok(!live.some((ad) => ad.id === 'ended-ad'), 'edited ended ad stays off the live banner list');

  blocked = false;
  try { await updateAdSlot('other', 'ended-ad', { title: '他人が終了広告を書き換え', description: '', linkUrl: '' }); }
  catch { blocked = true; }
  ok(blocked, 'other member cannot edit someone else ended ad');
  const endedUnchanged = await env.DB.prepare('SELECT title FROM ad_slots WHERE id = ?').bind('ended-ad').first<{ title: string }>();
  ok(endedUnchanged?.title === '終了後の見出し', 'foreign edit does not change the ended ad');

  blocked = false;
  try { await updateAdSlot('owner', 'stopped-ad', { title: '停止後', description: '', linkUrl: '' }); }
  catch { blocked = true; }
  ok(blocked, 'stopped ads cannot be edited');

  blocked = false;
  try { await updateAdSlot('owner', 'deleted-ad', { title: '削除後', description: '', linkUrl: '' }); }
  catch { blocked = true; }
  ok(blocked, 'deleted ads cannot be edited');

  await updateAdSlot('owner', 'empty-end-ad', { title: '終了日なしを直した', description: '', linkUrl: '' });
  const emptyEdited = await env.DB.prepare('SELECT title FROM ad_slots WHERE id = ?').bind('empty-end-ad').first<{ title: string }>();
  ok(emptyEdited?.title === '終了日なしを直した', 'ads without an end date remain editable');

  const preview = await previewAdExtend('owner', 'own-ad');
  ok(preview.canExtend && preview.extraDaysMax >= 1, 'owner sees remaining days when slots are free');

  const extended = await extendAdSlot('owner', 'own-ad', 2);
  ok(extended.endDate === shiftDate(today, 4), 'extend moves the end date by the requested days');
  const stored = await env.DB.prepare('SELECT end_date AS endDate FROM ad_slots WHERE id = ?').bind('own-ad').first<{ endDate: string }>();
  ok(stored?.endDate === shiftDate(today, 4), 'extended end date is stored');

  blocked = false;
  try { await extendAdSlot('other', 'own-ad', 1); }
  catch { blocked = true; }
  ok(blocked, 'other member cannot extend someone else ad');

  blocked = false;
  try { await previewAdExtend('other', 'own-ad'); }
  catch { blocked = true; }
  ok(blocked, 'other member cannot preview someone else ad');

  const ended = await previewAdExtend('owner', 'ended-ad');
  ok(!ended.canExtend && ended.reason.includes('終わった'), 'ended ads cannot be extended');
  blocked = false;
  try { await extendAdSlot('owner', 'ended-ad', 1); }
  catch { blocked = true; }
  ok(blocked, 'ended ads reject extend even after content was edited');
  const endedDates = await env.DB.prepare('SELECT end_date AS endDate FROM ad_slots WHERE id = ?').bind('ended-ad').first<{ endDate: string }>();
  ok(endedDates?.endDate === shiftDate(today, -1), 'failed extend leaves the ended ad dates unchanged');
  const stopped = await previewAdExtend('owner', 'stopped-ad');
  ok(!stopped.canExtend && stopped.reason.includes('停止'), 'stopped ads cannot be extended');

  const fillDay = shiftDate(today, 5);
  const fillers = Array.from({ length: 10 }, (_, index) => env.DB.prepare(`INSERT INTO ad_slots
    (id, member_id, month, start_date, end_date, status, created_at, placement, title)
    VALUES (?, 'other', ?, ?, ?, 'active', ?, 'banner', ?)`)
    .bind(`fill-${index}`, fillDay.slice(0, 7), fillDay, fillDay, now, `満枠${index}`));
  await env.DB.batch(fillers);

  const fullPreview = await previewAdExtend('owner', 'own-ad');
  ok(!fullPreview.canExtend && fullPreview.extraDaysMax === 0, 'full next day blocks extension');
  blocked = false;
  try { await extendAdSlot('owner', 'own-ad', 1); }
  catch { blocked = true; }
  ok(blocked, 'extend is rejected when the next day is full');
  const still = await env.DB.prepare('SELECT end_date AS endDate FROM ad_slots WHERE id = ?').bind('own-ad').first<{ endDate: string }>();
  ok(still?.endDate === shiftDate(today, 4), 'failed extend leaves the original end date');

  blocked = false;
  try { await extendAdSlot('owner', 'own-ad', 0); }
  catch { blocked = true; }
  ok(blocked, 'zero extra days are rejected');

  return Response.json({ pass: true, checks });
} };
export default worker;
