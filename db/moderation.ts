import { env } from 'cloudflare:workers';
import type { SessionUser } from '@/app/session-user';
import { isRequestReportReason, type RequestReportReason } from '@/app/request-policy';
import { ensureDatabase } from './data';

export type MemberReportKind = 'member' | 'message';

export type BlockedMember = {
  id: string;
  displayName: string;
  company: string;
  createdAt: string;
};

export type AccountDeletionResult = {
  done: boolean;
  pending: boolean;
  status: 'completed' | 'pending';
  message: string;
  retainedReasons: string[];
};

const deletionRetentionLabels: Record<string, string> = {
  line: 'LINE連携',
  billing: '課金・契約の記録',
  referral: '紹介特典の記録',
  messages: 'ほかの会員とのメッセージ',
  offers: 'オファー・紹介の記録',
  ads: '広告枠の記録',
  comments: 'ほかの会員のコメント',
  reports: 'ほかの会員からの異議申し立て',
  surveys: '例会アンケートの紹介',
  attendance: '例会の名簿',
  meeting: '例会との紐付け',
};

export async function blockedMemberIds(viewerId: string) {
  await ensureDatabase();
  const rows = await env.DB.prepare(`SELECT blocked_id AS id FROM member_blocks WHERE blocker_id = ?
    UNION SELECT blocker_id AS id FROM member_blocks WHERE blocked_id = ?`)
    .bind(viewerId, viewerId).all<{ id: string }>();
  return new Set(rows.results.map((row) => row.id));
}

export async function membersAreBlocked(leftId: string, rightId: string) {
  if (!leftId || !rightId || leftId === rightId) return false;
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT 1 FROM member_blocks
    WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`)
    .bind(leftId, rightId, rightId, leftId).first();
  return Boolean(row);
}

export async function assertCanContact(senderId: string, recipientId: string) {
  if (await membersAreBlocked(senderId, recipientId)) {
    throw new Error('この会員には、いま連絡できません。');
  }
}

export async function blockMember(user: SessionUser, targetId: string) {
  await ensureDatabase();
  if (!targetId || targetId === user.userId) throw new Error('自分自身はブロックできません。');
  const target = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(targetId).first();
  if (!target) throw new Error('この会員は見つかりませんでした。');
  await env.DB.batch([env.DB.prepare(`INSERT INTO member_blocks (blocker_id, blocked_id, created_at)
    VALUES (?, ?, ?) ON CONFLICT(blocker_id, blocked_id) DO NOTHING`).bind(user.userId,targetId,new Date().toISOString()),
    env.DB.prepare('DELETE FROM social_follows WHERE (follower_id=?1 AND author_id=?2) OR (follower_id=?2 AND author_id=?1)').bind(user.userId,targetId),
    env.DB.prepare('DELETE FROM follow_notices WHERE (member_id=?1 AND author_id=?2) OR (member_id=?2 AND author_id=?1)').bind(user.userId,targetId)]);

}

export async function unblockMember(user: SessionUser, targetId: string) {
  await ensureDatabase();
  await env.DB.prepare('DELETE FROM member_blocks WHERE blocker_id = ? AND blocked_id = ?')
    .bind(user.userId, targetId).run();
}

export async function listBlockedMembers(user: SessionUser): Promise<BlockedMember[]> {
  await ensureDatabase();
  const rows = await env.DB.prepare(`SELECT m.id, m.display_name AS displayName, m.company, b.created_at AS createdAt
    FROM member_blocks b JOIN members m ON m.id = b.blocked_id
    WHERE b.blocker_id = ? ORDER BY b.created_at DESC`)
    .bind(user.userId).all<BlockedMember>();
  return rows.results;
}

export async function createMemberReport(user: SessionUser, input: {
  targetKind: MemberReportKind; targetId: string; reason: RequestReportReason; details: string;
}) {
  await ensureDatabase();
  if (!isRequestReportReason(input.reason)) throw new Error('異議申し立ての理由を選んでください。');
  const details = input.details.trim().slice(0, 1000);
  if (input.reason === 'other' && details.length < 5) throw new Error('理由をもう少し詳しく入力してください。');

  let targetMemberId = '';
  if (input.targetKind === 'member') {
    targetMemberId = input.targetId;
  } else {
    const found = await findReportedMessage(input.targetId);
    if (!found) throw new Error('このメッセージは見つかりませんでした。');
    targetMemberId = found.senderId;
  }
  if (!targetMemberId || targetMemberId === user.userId) throw new Error('自分自身には異議申し立てできません。');
  const target = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(targetMemberId).first();
  if (!target) throw new Error('この会員は見つかりませんでした。');

  const existing = await env.DB.prepare(`SELECT id FROM member_reports
    WHERE reporter_id = ? AND target_kind = ? AND target_id = ?`)
    .bind(user.userId, input.targetKind, input.targetId).first();
  if (existing) throw new Error('この対象への異議申し立ては、すでに運営へ届いています。');

  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM member_reports WHERE reporter_id = ? AND created_at >= ?')
    .bind(user.userId, dayAgo).first<{ count: number }>();
  if (Number(recent?.count ?? 0) >= 10) throw new Error('1日に送れる異議申し立ては10件までです。');

  await env.DB.prepare(`INSERT INTO member_reports
    (id, reporter_id, target_kind, target_id, target_member_id, reason, details, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`)
    .bind(crypto.randomUUID(), user.userId, input.targetKind, input.targetId, targetMemberId, input.reason, details, new Date().toISOString())
    .run();
}

async function findReportedMessage(messageId: string) {
  for (const table of ['introduction_messages', 'ad_introduction_messages', 'direct_messages'] as const) {
    const row = await env.DB.prepare(`SELECT sender_id AS senderId FROM ${table} WHERE id = ?`)
      .bind(messageId).first<{ senderId: string }>();
    if (row) return row;
  }
  return null;
}

export async function memberHasAgreedToTerms(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT terms_agreed_at AS agreedAt FROM members WHERE id = ?')
    .bind(memberId).first<{ agreedAt: string }>();
  return Boolean(row?.agreedAt);
}

export async function agreeToTerms(user: SessionUser) {
  await ensureDatabase();
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE members SET terms_agreed_at = CASE WHEN terms_agreed_at = '' THEN ? ELSE terms_agreed_at END WHERE id = ?`)
    .bind(now, user.userId).run();
  return { agreedAt: now };
}

export async function requireTermsAgreement(memberId: string) {
  if (!await memberHasAgreedToTerms(memberId)) {
    throw new Error('案件を投稿する前に、利用規約と禁止事項への同意が必要です。');
  }
}

async function deletionRetentionReasons(memberId: string) {
  const reasons: string[] = [];
  const checks: [string, string][] = [
    ['line', 'SELECT 1 FROM line_accounts WHERE member_id = ?1'],
    ['billing', `SELECT 1 FROM members WHERE id = ?1 AND (stripe_customer_id <> '' OR stripe_subscription_id <> '' OR plan_source = 'stripe' OR (plan <> 'free' AND plan_source <> 'referral'))`],
    ['referral', 'SELECT 1 FROM members WHERE invited_by = ?1 AND id <> ?1 UNION SELECT 1 FROM referral_credits WHERE inviter_id = ?1 OR invitee_id = ?1'],
    ['messages', 'SELECT 1 FROM direct_messages WHERE sender_id = ?1 OR recipient_id = ?1'],
    ['offers', `SELECT 1 FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)
      UNION SELECT 1 FROM introduction_messages WHERE sender_id = ?1
      UNION SELECT 1 FROM ad_introductions WHERE introducer_id = ?1
      UNION SELECT 1 FROM ad_introduction_messages WHERE sender_id = ?1`],
    ['ads', `SELECT 1 FROM ad_slots WHERE member_id = ?1
      UNION SELECT 1 FROM ad_gifts WHERE member_id = ?1 AND (used_ad_id <> '' OR held_ad_id <> '' OR held_days <> 0)`],
    ['comments', 'SELECT 1 FROM request_comments WHERE member_id <> ?1 AND (request_id IN (SELECT id FROM requests WHERE author_id = ?1) OR thread_with = ?1)'],
    ['reports', 'SELECT 1 FROM request_reports WHERE reporter_id <> ?1 AND request_id IN (SELECT id FROM requests WHERE author_id = ?1)'],
    ['surveys', 'SELECT 1 FROM survey_introductions WHERE member_id = ?1 OR survey_id IN (SELECT id FROM matching_surveys WHERE member_id = ?1)'],
    ['attendance', 'SELECT 1 FROM attendance_people WHERE owner_id <> ?1 AND event_id IN (SELECT id FROM attendance_events WHERE owner_id = ?1)'],
  ];
  for (const [key, sql] of checks) {
    if (await env.DB.prepare(sql).bind(memberId).first()) reasons.push(key);
  }
  const meetingTable = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meeting_member_links'").first();
  if (meetingTable && await env.DB.prepare('SELECT 1 FROM meeting_member_links WHERE member_id = ?').bind(memberId).first()) {
    reasons.push('meeting');
  }
  return reasons;
}

async function freezeMemberForDeletion(memberId: string) {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE members SET membership_status = 'canceled', display_name = '退会した会員',
      avatar_key = '', avatar_version = avatar_version + 1, company = '', company_pr = '', facebook_url = ''
      WHERE id = ?`).bind(memberId),
    env.DB.prepare(`UPDATE requests SET status = 'closed' WHERE author_id = ? AND status = 'open'`).bind(memberId),
    env.DB.prepare('DELETE FROM mobile_sessions WHERE member_id = ?').bind(memberId),
    env.DB.prepare('DELETE FROM line_sessions WHERE member_id = ?').bind(memberId),
    env.DB.prepare('DELETE FROM mobile_push_tokens WHERE member_id = ?').bind(memberId),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE member_id = ?').bind(memberId),
    env.DB.prepare(`UPDATE account_deletion_requests SET updated_at = ? WHERE member_id = ? AND status = 'pending'`).bind(now, memberId),
  ]);
}

export async function requestAccountDeletion(user: SessionUser): Promise<AccountDeletionResult> {
  await ensureDatabase();
  const member = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(user.userId).first();
  if (!member) {
    return { done: true, pending: false, status: 'completed', message: 'アカウントはすでに削除されています。', retainedReasons: [] };
  }
  const existing = await env.DB.prepare(`SELECT id, status, retained_reasons AS retainedReasons
    FROM account_deletion_requests WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`)
    .bind(user.userId).first<{ id: string; status: string; retainedReasons: string }>();
  if (existing?.status === 'pending') {
    return {
      done: false, pending: true, status: 'pending',
      message: '削除の依頼はすでに受け付けています。運営が確認するまで、投稿とログインは止まります。',
      retainedReasons: parseReasons(existing.retainedReasons),
    };
  }

  const retained = await deletionRetentionReasons(user.userId);
  if (!retained.length) {
    const { deleteMobileAccount } = await import('./data');
    await deleteMobileAccount(user);
    const now = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO account_deletion_requests
      (id, member_id, status, immediate, retained_reasons, created_at, updated_at, completed_at, admin_note)
      VALUES (?, ?, 'completed', 1, '[]', ?, ?, ?, '')`)
      .bind(crypto.randomUUID(), user.userId, now, now, now).run();
    return {
      done: true, pending: false, status: 'completed',
      message: 'アカウントと、残す必要のないデータを削除しました。',
      retainedReasons: [],
    };
  }

  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO account_deletion_requests
    (id, member_id, status, immediate, retained_reasons, created_at, updated_at, completed_at, admin_note)
    VALUES (?, ?, 'pending', 0, ?, ?, ?, '', '')`)
    .bind(crypto.randomUUID(), user.userId, JSON.stringify(retained), now, now).run();
  await freezeMemberForDeletion(user.userId);
  return {
    done: false, pending: true, status: 'pending',
    message: '削除の依頼を受け付けました。ほかの会員とのやり取りや請求の記録は残し、運営が確認します。',
    retainedReasons: retained,
  };
}

export async function getAccountDeletionStatus(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT status, retained_reasons AS retainedReasons, created_at AS createdAt, completed_at AS completedAt
    FROM account_deletion_requests WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`)
    .bind(memberId).first<{ status: string; retainedReasons: string; createdAt: string; completedAt: string }>();
  if (!row) return null;
  return { ...row, retainedReasons: parseReasons(row.retainedReasons), labels: parseReasons(row.retainedReasons).map((key) => deletionRetentionLabels[key] ?? key) };
}

export function retentionLabels(reasons: string[]) {
  return reasons.map((key) => deletionRetentionLabels[key] ?? key);
}

function parseReasons(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export type AdminMemberReport = {
  id: string; targetKind: string; targetId: string; targetMemberId: string;
  reason: string; details: string; status: string; createdAt: string;
  reporterName: string; reporterEmail: string; targetName: string; targetEmail: string;
};

export type AdminDeletionRequest = {
  id: string; memberId: string; status: string; immediate: number; retainedReasons: string;
  createdAt: string; updatedAt: string; completedAt: string; adminNote: string;
  memberName: string; memberEmail: string; membershipStatus: string;
};

export async function adminMemberReports(limit = 200, readOnly = false): Promise<AdminMemberReport[]> {
  if (!readOnly) await ensureDatabase();
  const rows = await env.DB.prepare(`SELECT r.id, r.target_kind AS targetKind, r.target_id AS targetId,
    r.target_member_id AS targetMemberId, r.reason, r.details, r.status, r.created_at AS createdAt,
    reporter.display_name AS reporterName, reporter.email AS reporterEmail,
    target.display_name AS targetName, target.email AS targetEmail
    FROM member_reports r
    JOIN members reporter ON reporter.id = r.reporter_id
    JOIN members target ON target.id = r.target_member_id
    ORDER BY CASE WHEN r.status = 'new' THEN 0 ELSE 1 END, r.created_at DESC
    LIMIT ${Number(limit)}`).all<AdminMemberReport>();
  return rows.results;
}

export async function adminSetMemberReportDone(reportId: string, done: boolean) {
  await ensureDatabase();
  await env.DB.prepare('UPDATE member_reports SET status = ? WHERE id = ?')
    .bind(done ? 'done' : 'new', reportId).run();
}

export async function adminHideReportedRequest(requestId: string) {
  await ensureDatabase();
  await env.DB.prepare(`UPDATE requests SET status = 'closed' WHERE id = ?`).bind(requestId).run();
}

export async function adminSuspendReportedMember(memberId: string) {
  await ensureDatabase();
  await env.DB.prepare(`UPDATE members SET membership_status = 'canceled' WHERE id = ?`).bind(memberId).run();
}

export async function adminDeletionRequests(limit = 200, readOnly = false): Promise<AdminDeletionRequest[]> {
  if (!readOnly) await ensureDatabase();
  const rows = await env.DB.prepare(`SELECT d.id, d.member_id AS memberId, d.status, d.immediate,
    d.retained_reasons AS retainedReasons, d.created_at AS createdAt, d.updated_at AS updatedAt,
    d.completed_at AS completedAt, d.admin_note AS adminNote,
    COALESCE(m.display_name, '削除済み') AS memberName, COALESCE(m.email, '') AS memberEmail,
    COALESCE(m.membership_status, 'canceled') AS membershipStatus
    FROM account_deletion_requests d
    LEFT JOIN members m ON m.id = d.member_id
    ORDER BY CASE WHEN d.status = 'pending' THEN 0 ELSE 1 END, d.created_at DESC
    LIMIT ${Number(limit)}`).all<AdminDeletionRequest>();
  return rows.results;
}

export async function adminCompleteDeletionRequest(requestId: string, note: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT id, member_id AS memberId, status FROM account_deletion_requests WHERE id = ?`)
    .bind(requestId).first<{ id: string; memberId: string; status: string }>();
  if (!row) throw new Error('削除依頼が見つかりませんでした。');
  if (row.status !== 'pending') throw new Error('この削除依頼はすでに処理済みです。');
  const now = new Date().toISOString();
  // 請求・共有記録は残す。会員行は止め、表示名は退会済みのままにする。
  await env.DB.prepare(`UPDATE members SET membership_status = 'canceled', display_name = '退会した会員' WHERE id = ?`)
    .bind(row.memberId).run();
  await env.DB.prepare(`UPDATE account_deletion_requests
    SET status = 'completed', updated_at = ?, completed_at = ?, admin_note = ? WHERE id = ?`)
    .bind(now, now, note.trim().slice(0, 500), requestId).run();
}
