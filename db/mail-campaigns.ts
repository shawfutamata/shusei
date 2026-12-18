import { env } from 'cloudflare:workers';
import { serviceName, serviceUrl } from '@/app/brand';
import {
  audienceFilterSql, cleanMailDraft, cleanTemplateName, formatJst, isMailAudience, renderCampaignMail,
  signUnsubscribeToken, readUnsubscribeToken, type MailAudience, type MailDraft,
} from '@/app/mail-render';
import { ensureDatabase } from './data';
import { lineEmailNoticeAllowed } from './line-email-consent';

export type MailCounts = { active: number; line_unlinked: number; line_linked: number };

export type MailTemplate = {
  id: string; name: string; subject: string; body: string; ctaLabel: string; ctaUrl: string; updatedAt: string;
};

export type MailCampaign = {
  id: string; subject: string; body: string; ctaLabel: string; ctaUrl: string; audience: MailAudience;
  audienceLabel: string; status: string; scheduledAt: string; scheduledLabel: string; sentAt: string;
  targetCount: number; successCount: number; failureCount: number; skippedCount: number;
  createdBy: string; errorMessage: string; updatedAt: string;
};

export type MailPreferences = { newsletter: boolean; message: boolean; request: boolean; offer: boolean };

type CampaignRow = {
  id: string; subject: string; body: string; ctaLabel: string; ctaUrl: string; audience: string;
  status: string; scheduledAt: string; sentAt: string; targetCount: number; successCount: number;
  failureCount: number; skippedCount: number; createdBy: string; errorMessage: string; updatedAt: string;
};

const campaignSelect = `id, subject, body, cta_label AS ctaLabel, cta_url AS ctaUrl, audience, status,
  scheduled_at AS scheduledAt, sent_at AS sentAt, target_count AS targetCount, success_count AS successCount,
  failure_count AS failureCount, skipped_count AS skippedCount, created_by AS createdBy,
  error_message AS errorMessage, updated_at AS updatedAt`;

function pepper() {
  const value = env.AUTH_CODE_PEPPER || (import.meta.env.DEV ? 'local-development-pepper' : '');
  if (!value) throw new Error('配信停止リンクの設定が未完了です。');
  return value;
}

function toCampaign(row: CampaignRow): MailCampaign {
  const audience = isMailAudience(row.audience) ? row.audience : 'active';
  return {
    ...row,
    audience,
    audienceLabel: audienceLabel(audience),
    scheduledLabel: formatJst(row.scheduledAt),
    targetCount: Number(row.targetCount),
    successCount: Number(row.successCount),
    failureCount: Number(row.failureCount),
    skippedCount: Number(row.skippedCount),
  };
}

function audienceLabel(audience: MailAudience) {
  if (audience === 'line_unlinked') return 'LINE未連携の有効会員';
  if (audience === 'line_linked') return 'LINE連携済みの有効会員';
  return '有効会員全員';
}

async function countAudience(audience: MailAudience) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members m WHERE ${audienceFilterSql(audience)}`).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export async function mailOverview() {
  await ensureDatabase();
  const [templates, campaigns, active, lineUnlinked, lineLinked] = await Promise.all([
    env.DB.prepare(`SELECT id, name, subject, body, cta_label AS ctaLabel, cta_url AS ctaUrl, updated_at AS updatedAt
      FROM mail_templates ORDER BY name`).all<MailTemplate>(),
    env.DB.prepare(`SELECT ${campaignSelect} FROM mail_campaigns ORDER BY updated_at DESC LIMIT 100`).all<CampaignRow>(),
    countAudience('active'),
    countAudience('line_unlinked'),
    countAudience('line_linked'),
  ]);
  return {
    templates: templates.results,
    campaigns: campaigns.results.map(toCampaign),
    counts: { active, line_unlinked: lineUnlinked, line_linked: lineLinked } satisfies MailCounts,
  };
}

export async function saveMailTemplate(input: MailDraft & { id?: string; name: string }) {
  await ensureDatabase();
  const draft = cleanMailDraft(input);
  const name = cleanTemplateName(input.name);
  const now = new Date().toISOString();
  const id = input.id?.trim() || crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO mail_templates (id, name, subject, body, cta_label, cta_url, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, subject = excluded.subject, body = excluded.body,
      cta_label = excluded.cta_label, cta_url = excluded.cta_url, updated_at = excluded.updated_at`)
    .bind(id, name, draft.subject, draft.body, draft.ctaLabel, draft.ctaUrl, now, now).run();
  return id;
}

export async function deleteMailTemplate(id: string) {
  await ensureDatabase();
  await env.DB.prepare('DELETE FROM mail_templates WHERE id = ?').bind(id).run();
}

async function writeCampaign(id: string, draft: MailDraft, createdBy: string, status: string, scheduledAt: string) {
  const now = new Date().toISOString();
  const existing = await env.DB.prepare('SELECT status FROM mail_campaigns WHERE id = ?').bind(id).first<{ status: string }>();
  if (existing && existing.status !== 'draft' && existing.status !== 'scheduled') {
    throw new Error('送信を始めたメールは、文面を変更できません。');
  }
  const written = await env.DB.prepare(`INSERT INTO mail_campaigns (
      id, subject, body, cta_label, cta_url, audience, status, scheduled_at, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET subject = excluded.subject, body = excluded.body, cta_label = excluded.cta_label,
      cta_url = excluded.cta_url, audience = excluded.audience, status = excluded.status,
      scheduled_at = excluded.scheduled_at, updated_at = excluded.updated_at
    WHERE mail_campaigns.status IN ('draft', 'scheduled')`)
    .bind(id, draft.subject, draft.body, draft.ctaLabel, draft.ctaUrl, draft.audience, status, scheduledAt, createdBy, now, now).run();
  if (!written.meta.changes) throw new Error('送信を始めたメールは、文面を変更できません。');
  return id;
}

export async function saveMailDraft(input: MailDraft & { id?: string }, createdBy: string) {
  await ensureDatabase();
  const draft = cleanMailDraft(input);
  const id = input.id?.trim() || crypto.randomUUID();
  const existing = id ? await env.DB.prepare('SELECT status, scheduled_at AS scheduledAt FROM mail_campaigns WHERE id = ?')
    .bind(id).first<{ status: string; scheduledAt: string }>() : null;
  const status = existing?.status === 'scheduled' ? 'scheduled' : 'draft';
  return writeCampaign(id, draft, createdBy, status, existing?.status === 'scheduled' ? existing.scheduledAt : '');
}

export async function scheduleMailCampaign(input: MailDraft & { id?: string; scheduledAt: string }, createdBy: string) {
  await ensureDatabase();
  const draft = cleanMailDraft(input);
  const when = Date.parse(input.scheduledAt);
  if (!input.scheduledAt || Number.isNaN(when) || when < Date.now() + 30_000) {
    throw new Error('予約日時は、今よりあとの日本時間を指定してください。');
  }
  const id = input.id?.trim() || crypto.randomUUID();
  const existing = await env.DB.prepare('SELECT status FROM mail_campaigns WHERE id = ?').bind(id).first<{ status: string }>();
  if (existing && existing.status !== 'draft' && existing.status !== 'scheduled') {
    throw new Error('このメールは予約を変更できません。');
  }
  await writeCampaign(id, draft, createdBy, 'scheduled', new Date(when).toISOString());
  return id;
}

export async function cancelScheduledCampaign(id: string) {
  await ensureDatabase();
  const result = await env.DB.prepare(`UPDATE mail_campaigns SET status = 'canceled', updated_at = ?
    WHERE id = ? AND status = 'scheduled'`).bind(new Date().toISOString(), id).run();
  if (!result.meta.changes) throw new Error('予約中のメールだけ取り消せます。');
}

export async function rescheduleCampaign(id: string, scheduledAt: string) {
  await ensureDatabase();
  const when = Date.parse(scheduledAt);
  if (Number.isNaN(when) || when < Date.now() + 30_000) throw new Error('予約日時は、今よりあとの日本時間を指定してください。');
  const result = await env.DB.prepare(`UPDATE mail_campaigns SET scheduled_at = ?, updated_at = ?
    WHERE id = ? AND status = 'scheduled'`).bind(new Date(when).toISOString(), new Date().toISOString(), id).run();
  if (!result.meta.changes) throw new Error('予約中のメールだけ日時を変更できます。');
}

export async function copyCampaignDraft(id: string, createdBy: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT subject, body, cta_label AS ctaLabel, cta_url AS ctaUrl, audience
    FROM mail_campaigns WHERE id = ?`).bind(id).first<MailDraft>();
  if (!row || !isMailAudience(row.audience)) throw new Error('元のメールが見つかりません。');
  return saveMailDraft(row, createdBy);
}

async function eligibleMembers(audience: MailAudience) {
  return env.DB.prepare(`SELECT m.id, m.email FROM members m WHERE ${audienceFilterSql(audience)} ORDER BY m.created_at`)
    .all<{ id: string; email: string }>();
}

async function snapshotRecipients(campaignId: string, audience: MailAudience) {
  const members = await eligibleMembers(audience);
  for (let index = 0; index < members.results.length; index += 40) {
    const slice = members.results.slice(index, index + 40);
    await env.DB.batch(slice.map((member) => env.DB.prepare(
      `INSERT OR IGNORE INTO mail_campaign_recipients (id, campaign_id, member_id, email, status)
       VALUES (?, ?, ?, ?, 'pending')`,
    ).bind(crypto.randomUUID(), campaignId, member.id, member.email)));
  }
  await refreshCampaignCounts(campaignId);
  return members.results.length;
}

async function refreshCampaignCounts(campaignId: string) {
  const counts = await env.DB.prepare(`SELECT
      SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS successCount,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failureCount,
      SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skippedCount,
      SUM(CASE WHEN status IN ('pending', 'sending') THEN 1 ELSE 0 END) AS remaining,
      COUNT(*) AS targetCount
    FROM mail_campaign_recipients WHERE campaign_id = ?`)
    .bind(campaignId).first<{ successCount: number; failureCount: number; skippedCount: number; remaining: number; targetCount: number }>();
  const success = Number(counts?.successCount ?? 0);
  const failure = Number(counts?.failureCount ?? 0);
  const skipped = Number(counts?.skippedCount ?? 0);
  const remaining = Number(counts?.remaining ?? 0);
  const target = Number(counts?.targetCount ?? 0);
  const finished = remaining === 0;
  const status = !finished ? 'sending' : failure > 0 && success === 0 ? 'failed' : 'sent';
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE mail_campaigns SET status = ?, target_count = ?, success_count = ?, failure_count = ?,
      skipped_count = ?, sent_at = CASE WHEN ? = 'sent' OR ? = 'failed' THEN COALESCE(NULLIF(sent_at, ''), ?) ELSE sent_at END,
      error_message = CASE WHEN ? = 0 AND ? = 'sent' THEN '' ELSE error_message END, updated_at = ?
    WHERE id = ?`).bind(status, target, success, failure, skipped, status, status, now, remaining, status, now, campaignId).run();
  return { status, target, success, failure, skipped, remaining };
}

async function sendOne(campaign: CampaignRow, memberId: string, email: string) {
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) {
    return { ok: false, error: 'メールの送信設定が未完了です。', retry: false };
  }
  const token = await signUnsubscribeToken(memberId, pepper());
  const unsubscribePage = `${serviceUrl}/mail/unsubscribe?token=${encodeURIComponent(token)}`;
  const unsubscribeApi = `${serviceUrl}/api/mail/unsubscribe?token=${encodeURIComponent(token)}`;
  const rendered = renderCampaignMail({
    subject: campaign.subject,
    body: campaign.body,
    ctaLabel: campaign.ctaLabel,
    ctaUrl: campaign.ctaUrl,
    unsubscribeUrl: unsubscribePage,
    serviceName,
    settingsUrl: `${serviceUrl}/settings/mail`,
  });
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [email],
      subject: campaign.subject,
      html: rendered.html,
      text: rendered.text,
      headers: {
        'List-Unsubscribe': `<${unsubscribeApi}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  });
  const payload = await response.json().catch(() => null) as { id?: string; message?: string } | null;
  if (response.status === 429) return { ok: false, error: '送信サービスが混み合っています。しばらくしてから続きを送ります。', retry: true };
  if (!response.ok) return { ok: false, error: (payload?.message || '送信できませんでした。').slice(0, 300), retry: false };
  return { ok: true, id: payload?.id || '', retry: false };
}

async function deliverPending(campaignId: string, limit: number) {
  const cutoff = new Date(Date.now() - 10 * 60_000).toISOString();
  await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'pending'
    WHERE campaign_id = ? AND status = 'sending' AND sent_at <> '' AND sent_at < ?`).bind(campaignId, cutoff).run();
  const campaign = await env.DB.prepare(`SELECT ${campaignSelect} FROM mail_campaigns WHERE id = ?`)
    .bind(campaignId).first<CampaignRow>();
  if (!campaign) throw new Error('メールが見つかりません。');
  const pending = await env.DB.prepare(`SELECT id, member_id AS memberId FROM mail_campaign_recipients
    WHERE campaign_id = ? AND status = 'pending' LIMIT ?`).bind(campaignId, limit).all<{ id: string; memberId: string }>();
  let stopped = false;
  for (const row of pending.results) {
    if (stopped) break;
    const claimed = await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'sending', sent_at = ?
      WHERE id = ? AND status = 'pending'`).bind(new Date().toISOString(), row.id).run();
    if (!claimed.meta.changes) continue;
    const member = await env.DB.prepare(`SELECT email, mail_on_newsletter AS newsletter, membership_status AS status
      FROM members WHERE id = ?`).bind(row.memberId).first<{ email: string; newsletter: number; status: string }>();
    const allowed = Boolean(member?.email) && Number(member?.newsletter) === 1 && member?.status === 'active'
      && await lineEmailNoticeAllowed(row.memberId);
    if (!allowed) {
      await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'skipped', error_message = ?, sent_at = ?
        WHERE id = ?`).bind('配信停止、または対象外になりました。', new Date().toISOString(), row.id).run();
      continue;
    }
    try {
      const result = await sendOne(campaign, row.memberId, member!.email);
      if (result.retry) {
        await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'pending', error_message = ? WHERE id = ?`)
          .bind(result.error, row.id).run();
        await env.DB.prepare(`UPDATE mail_campaigns SET error_message = ?, updated_at = ? WHERE id = ?`)
          .bind(result.error, new Date().toISOString(), campaignId).run();
        stopped = true;
        break;
      }
      if (result.ok) {
        await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'sent', email = ?, provider_message_id = ?, error_message = '', sent_at = ?
          WHERE id = ?`).bind(member!.email, result.id, new Date().toISOString(), row.id).run();
      } else {
        await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'failed', error_message = ?, sent_at = ? WHERE id = ?`)
          .bind(result.error, new Date().toISOString(), row.id).run();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '送信できませんでした。';
      await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'failed', error_message = ?, sent_at = ? WHERE id = ?`)
        .bind(message.slice(0, 300), new Date().toISOString(), row.id).run();
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return { ...await refreshCampaignCounts(campaignId), paused: stopped };
}

export async function sendCampaignNow(input: MailDraft & { id?: string; expectedCount: number }, createdBy: string) {
  await ensureDatabase();
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) throw new Error('メールの送信設定が未完了です。');
  const draft = cleanMailDraft(input);
  const count = await countAudience(draft.audience);
  const id = input.id?.trim() || crypto.randomUUID();
  const existing = await env.DB.prepare('SELECT status FROM mail_campaigns WHERE id = ?').bind(id).first<{ status: string }>();
  if (!existing || existing.status === 'draft' || existing.status === 'scheduled') {
    if (count === 0) throw new Error('送信できる会員がいません。配信停止や退会の方は対象に入りません。');
    if (count !== input.expectedCount) {
      throw new Error(`対象人数が${count}人に変わっています。画面を確認してから、もう一度送信してください。`);
    }
  }
  if (existing?.status === 'sent' || existing?.status === 'canceled') throw new Error('このメールは、もう送信できません。');
  if (!existing || existing.status === 'draft' || existing.status === 'scheduled') {
    await writeCampaign(id, draft, createdBy, 'sending', '');
    await snapshotRecipients(id, draft.audience);
    const now = new Date().toISOString();
    await env.DB.prepare(`UPDATE mail_campaigns SET status = 'sending', sent_at = ?, updated_at = ? WHERE id = ?`).bind(now, now, id).run();
  } else if (existing.status === 'failed') {
    await env.DB.prepare(`UPDATE mail_campaign_recipients SET status = 'pending', error_message = ''
      WHERE campaign_id = ? AND status = 'failed'`).bind(id).run();
    await env.DB.prepare(`UPDATE mail_campaigns SET status = 'sending', updated_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), id).run();
  }
  const started = Date.now();
  let progress = { ...await refreshCampaignCounts(id), paused: false };
  while (progress.remaining > 0 && !progress.paused && Date.now() - started < 18_000) {
    progress = await deliverPending(id, 8);
  }
  return { id, ...progress };
}

export async function sendCampaignTest(draftInput: MailDraft, to: string, memberId: string) {
  await ensureDatabase();
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) throw new Error('メールの送信設定が未完了です。');
  const draft = cleanMailDraft(draftInput);
  const email = to.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('テスト送信先のメールアドレスを確認してください。');
  const token = await signUnsubscribeToken(memberId, pepper());
  const subject = draft.subject.startsWith('[テスト]') ? draft.subject : `[テスト] ${draft.subject}`;
  const rendered = renderCampaignMail({
    ...draft,
    subject,
    unsubscribeUrl: `${serviceUrl}/mail/unsubscribe?token=${encodeURIComponent(token)}`,
    serviceName,
    settingsUrl: `${serviceUrl}/settings/mail`,
  });
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [email],
      subject,
      html: rendered.html,
      text: rendered.text,
      headers: {
        'List-Unsubscribe': `<${serviceUrl}/api/mail/unsubscribe?token=${encodeURIComponent(token)}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  });
  if (!response.ok) throw new Error('テストメールを送信できませんでした。');
  return { ok: true, to: email };
}

export async function campaignRecipients(id: string) {
  await ensureDatabase();
  const campaign = await env.DB.prepare(`SELECT ${campaignSelect} FROM mail_campaigns WHERE id = ?`).bind(id).first<CampaignRow>();
  if (!campaign) return null;
  const rows = await env.DB.prepare(`SELECT email, status, error_message AS errorMessage, sent_at AS sentAt
    FROM mail_campaign_recipients WHERE campaign_id = ? ORDER BY status, email LIMIT 300`).bind(id).all<{
    email: string; status: string; errorMessage: string; sentAt: string;
  }>();
  return { campaign: toCampaign(campaign), recipients: rows.results };
}

export async function processScheduledCampaigns() {
  await ensureDatabase();
  const now = new Date().toISOString();
  const due = await env.DB.prepare(`SELECT id, audience FROM mail_campaigns
    WHERE status = 'scheduled' AND scheduled_at <> '' AND scheduled_at <= ? ORDER BY scheduled_at LIMIT 5`)
    .all<{ id: string; audience: string }>();
  for (const row of due.results) {
    const claimed = await env.DB.prepare(`UPDATE mail_campaigns SET status = 'sending', sent_at = ?, updated_at = ?
      WHERE id = ? AND status = 'scheduled'`).bind(now, now, row.id).run();
    if (!claimed.meta.changes || !isMailAudience(row.audience)) continue;
    await snapshotRecipients(row.id, row.audience);
  }
  const sending = await env.DB.prepare(`SELECT id FROM mail_campaigns WHERE status = 'sending' ORDER BY updated_at LIMIT 3`)
    .all<{ id: string }>();
  const results = [];
  const started = Date.now();
  for (const row of sending.results) {
    if (Date.now() - started > 18_000) break;
    results.push({ id: row.id, ...await deliverPending(row.id, 8) });
  }
  return { campaigns: results };
}

export async function getMailPreferences(memberId: string): Promise<MailPreferences> {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT mail_on_newsletter AS newsletter, mail_on_message AS message,
      mail_on_request AS requestMail, mail_on_offer AS offer
    FROM members WHERE id = ?`).bind(memberId).first<{ newsletter: number; message: number; requestMail: number; offer: number }>();
  return {
    newsletter: Number(row?.newsletter ?? 1) === 1,
    message: Number(row?.message ?? 1) === 1,
    request: Number(row?.requestMail ?? 1) === 1,
    offer: Number(row?.offer ?? 1) === 1,
  };
}

export async function saveMailPreferences(memberId: string, prefs: MailPreferences) {
  await ensureDatabase();
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE members SET mail_on_newsletter = ?, mail_on_message = ?, mail_on_request = ?, mail_on_offer = ?
    WHERE id = ?`).bind(prefs.newsletter ? 1 : 0, prefs.message ? 1 : 0, prefs.request ? 1 : 0, prefs.offer ? 1 : 0, memberId).run();
  const anyOn = prefs.newsletter || prefs.message || prefs.request || prefs.offer;
  await env.DB.prepare(`UPDATE line_data_origins SET email_notice_consent = ?, email_notice_consent_at = ? WHERE member_id = ?`)
    .bind(anyOn ? 1 : 0, now, memberId).run();
  return getMailPreferences(memberId);
}

export async function unsubscribeNewsletter(token: string) {
  await ensureDatabase();
  const memberId = await readUnsubscribeToken(token, pepper());
  if (!memberId) return false;
  await env.DB.prepare('UPDATE members SET mail_on_newsletter = 0 WHERE id = ?').bind(memberId).run();
  return true;
}

export async function unsubscribeState(token: string) {
  await ensureDatabase();
  const memberId = await readUnsubscribeToken(token, pepper());
  if (!memberId) return { valid: false, newsletter: false };
  const prefs = await getMailPreferences(memberId);
  const exists = await env.DB.prepare('SELECT 1 FROM members WHERE id = ?').bind(memberId).first();
  return { valid: Boolean(exists), newsletter: prefs.newsletter };
}
