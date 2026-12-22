import { ensureDatabase, getBoardData, requestMobileAuthCode, verifyMobileAuthCode, createRequest } from '../db/data';
import { agreeToTerms, blockMember, createMemberReport, listBlockedMembers, requestAccountDeletion, unblockMember } from '../db/moderation';
import { env } from 'cloudflare:workers';

const worker = { async fetch(request: Request) {
  try {
    await ensureDatabase();
    const body = await request.json() as Record<string, string>;
    const user = (id: string) => ({ userId: id, email: `${id}@example.test`, displayName: id, fullName: id });
    if (body.action === 'seed') {
      const now = new Date().toISOString();
      for (const id of ['alice', 'bob', 'carol']) {
        await env.DB.prepare(`INSERT INTO members (id, email, display_name, membership_status, created_at, terms_agreed_at)
          VALUES (?, ?, ?, 'active', ?, ?)`).bind(id, `${id}@example.test`, id, now, now).run();
      }
      await env.DB.prepare(`INSERT INTO requests (id, author_id, category, work_intent, title, description, budget_label, area, deadline, status, created_at)
        VALUES ('bob-post', 'bob', 'project', 'seek-work', 'ボブの案件', '内装の相談です', '応相談', '東京', '2099-01-01', 'open', ?)`).bind(now).run();
      return Response.json({ ok: true });
    }
    if (body.action === 'block') { await blockMember(user('alice'), 'bob'); return Response.json({ board: (await getBoardData(user('alice'))).requests.map((row) => row.id), blocks: await listBlockedMembers(user('alice')) }); }
    if (body.action === 'unblock') { await unblockMember(user('alice'), 'bob'); return Response.json({ board: (await getBoardData(user('alice'))).requests.map((row) => row.id) }); }
    if (body.action === 'report-member') { await createMemberReport(user('alice'), { targetKind: 'member', targetId: 'bob', reason: 'inappropriate', details: '' }); return Response.json({ ok: true }); }
    if (body.action === 'filter') {
      try { await createRequest(user('alice'), { category: 'project', title: '死ね', description: '相談です', budgetLabel: '応相談', budgetBand: 'negotiable', area: '東京', industryTags: [], deadline: '2099-01-01' }); return Response.json({ blocked: false }); }
      catch (error) { return Response.json({ blocked: true, error: error instanceof Error ? error.message : '' }); }
    }
    if (body.action === 'agree') { await agreeToTerms(user('alice')); return Response.json({ ok: true }); }
    if (body.action === 'delete-safe') { return Response.json(await requestAccountDeletion(user('carol'))); }
    if (body.action === 'delete-shared') {
      await env.DB.prepare(`INSERT INTO direct_messages (id, pair_key, sender_id, recipient_id, body, created_at) VALUES ('dm1', 'alice:bob', 'alice', 'bob', 'こんにちは', ?)`).bind(new Date().toISOString()).run();
      return Response.json(await requestAccountDeletion(user('alice')));
    }
    if (body.action === 'review-login') {
      await requestMobileAuthCode(body.email);
      const first = await verifyMobileAuthCode(body.email, body.code);
      await requestMobileAuthCode(body.email);
      const second = await verifyMobileAuthCode(body.email, body.code);
      return Response.json({ first: Boolean(first.token), second: Boolean(second.token) });
    }
    return Response.json({ error: 'unknown' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Error' }, { status: 400 });
  }
} };

export default worker;
