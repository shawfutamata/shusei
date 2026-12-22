import { assignMissingMemberNumbers, createRequest, ensureDatabase, getMobileSessionAccess, requestMobileAuthCode, verifyMobileAuthCode } from '../db/data';
import { isAdminEmail } from '../app/admin-emails';
import { agreeToTerms, requestAccountDeletion } from '../db/moderation';
import { env } from 'cloudflare:workers';

const worker = { async fetch(request: Request) {
  try {
    await ensureDatabase();
    const body = await request.json() as Record<string, string>;
    if (body.action === 'seed-member') {
      const now = new Date().toISOString();
      await env.DB.prepare(`INSERT INTO members (id, email, display_name, membership_status, created_at, terms_agreed_at)
        VALUES (?, ?, ?, 'active', ?, ?)`).bind(body.id, body.email, body.id, now, now).run();
      return Response.json({ ok: true });
    }
    if (body.action === 'request') {
      await requestMobileAuthCode(body.email);
      return Response.json({ ok: true });
    }
    if (body.action === 'verify') {
      const session = await verifyMobileAuthCode(body.email, body.code);
      const access = await getMobileSessionAccess(session.token);
      return Response.json({
        ok: Boolean(session.token),
        admin: isAdminEmail(session.user.email),
        canUseApp: Boolean(access?.membership.canUseApp),
        userId: session.user.userId,
      });
    }
    if (body.action === 'admin') {
      return Response.json({ admin: isAdminEmail(body.email) });
    }
    if (body.action === 'attempts') {
      const row = await env.DB.prepare('SELECT attempts FROM mobile_auth_codes WHERE email = ?').bind(body.email).first<{ attempts: number }>();
      return Response.json({ attempts: row?.attempts ?? null });
    }
    if (body.action === 'expire-code') {
      await env.DB.prepare('UPDATE mobile_auth_codes SET expires_at = ? WHERE email = ?')
        .bind(new Date(Date.now() - 1000).toISOString(), body.email).run();
      return Response.json({ ok: true });
    }
    if (body.action === 'member') {
      const row = await env.DB.prepare('SELECT id, membership_status AS status, display_name AS displayName, invite_code AS inviteCode, member_no AS memberNo, created_at AS createdAt, avatar_key AS avatarKey FROM members WHERE email = ?')
        .bind(body.email).first();
      return Response.json({ member: row });
    }
    if (body.action === 'seed-numbered') {
      await env.DB.prepare(`INSERT INTO members (id, email, display_name, membership_status, member_no, created_at)
        VALUES (?, ?, ?, 'active', ?, ?)`).bind(body.id, body.email, body.id, Number(body.memberNo), body.createdAt).run();
      return Response.json({ ok: true });
    }
    if (body.action === 'seed-unnumbered') {
      await env.DB.prepare(`INSERT INTO members (id, email, display_name, membership_status, member_no, created_at)
        VALUES (?, ?, ?, 'active', 0, ?)`).bind(body.id, body.email, body.id, body.createdAt).run();
      return Response.json({ ok: true });
    }
    if (body.action === 'legacy-rank') {
      const row = await env.DB.prepare(`SELECT (
          SELECT COUNT(*) FROM members AS earlier
          WHERE earlier.created_at < members.created_at
             OR (earlier.created_at = members.created_at AND earlier.id <= members.id)
        ) AS rank FROM members WHERE id = ?`).bind(body.id).first<{ rank: number }>();
      const taken = await env.DB.prepare('SELECT id FROM members WHERE member_no = ? AND id != ?').bind(row?.rank ?? 0, body.id).first();
      return Response.json({ rank: row?.rank ?? 0, collides: Boolean(taken) });
    }
    if (body.action === 'renumber') {
      await assignMissingMemberNumbers();
      const rows = await env.DB.prepare('SELECT id, member_no AS memberNo FROM members ORDER BY member_no, id').all();
      return Response.json({ members: rows.results });
    }
    if (body.action === 'post-without-avatar') {
      const member = await env.DB.prepare('SELECT id, email, display_name AS displayName, avatar_key AS avatarKey FROM members WHERE email = ?')
        .bind(body.email).first<{ id: string; email: string; displayName: string; avatarKey: string }>();
      if (!member) return Response.json({ error: 'missing' }, { status: 400 });
      const user = { userId: member.id, email: member.email, displayName: member.displayName, fullName: member.displayName };
      await agreeToTerms(user);
      const created = await createRequest(user, { category: 'project', title: '審査用の投稿確認', description: '写真なしで投稿できるかの確認です', budgetLabel: '応相談', budgetBand: 'negotiable', area: '東京', industryTags: [], deadline: '2099-01-01' });
      return Response.json({ id: created.id, avatarKey: member.avatarKey });
    }
    if (body.action === 'delete') {
      const member = await env.DB.prepare('SELECT id, email, display_name AS displayName FROM members WHERE email = ?')
        .bind(body.email).first<{ id: string; email: string; displayName: string }>();
      if (!member) return Response.json({ error: 'missing' }, { status: 400 });
      return Response.json(await requestAccountDeletion({ userId: member.id, email: member.email, displayName: member.displayName, fullName: member.displayName }));
    }
    if (body.action === 'share-and-delete') {
      const member = await env.DB.prepare('SELECT id, email, display_name AS displayName FROM members WHERE email = ?')
        .bind(body.email).first<{ id: string; email: string; displayName: string }>();
      if (!member) return Response.json({ error: 'missing' }, { status: 400 });
      await env.DB.prepare(`INSERT INTO members (id, email, display_name, membership_status, created_at)
        VALUES ('peer', 'peer@example.test', 'peer', 'active', ?)`).bind(new Date().toISOString()).run();
      await env.DB.prepare(`INSERT INTO direct_messages (id, pair_key, sender_id, recipient_id, body, created_at)
        VALUES ('review-dm', ?, ?, 'peer', 'hello', ?)`).bind(`${member.id}:peer`, member.id, new Date().toISOString()).run();
      return Response.json(await requestAccountDeletion({ userId: member.id, email: member.email, displayName: member.displayName, fullName: member.displayName }));
    }
    return Response.json({ error: 'unknown' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Error' }, { status: 400 });
  }
} };

export default worker;
