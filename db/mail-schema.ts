import { env } from 'cloudflare:workers';
import { serviceUrl } from '@/app/brand';

/** 表は CREATE IF NOT EXISTS。列の追加は db/data.ts の PRAGMA 確認が行う。 */
export const mailStatements = [
  `CREATE TABLE IF NOT EXISTS mail_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    cta_label TEXT NOT NULL DEFAULT '',
    cta_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS mail_campaigns (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    cta_label TEXT NOT NULL DEFAULT '',
    cta_url TEXT NOT NULL DEFAULT '',
    audience TEXT NOT NULL DEFAULT 'active',
    status TEXT NOT NULL DEFAULT 'draft',
    scheduled_at TEXT NOT NULL DEFAULT '',
    sent_at TEXT NOT NULL DEFAULT '',
    target_count INTEGER NOT NULL DEFAULT 0,
    success_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS mail_campaign_recipients (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    provider_message_id TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    sent_at TEXT NOT NULL DEFAULT ''
  )`,
  'CREATE INDEX IF NOT EXISTS idx_mail_campaigns_status ON mail_campaigns(status, scheduled_at)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_campaign_recipients_once ON mail_campaign_recipients(campaign_id, member_id)',
  'CREATE INDEX IF NOT EXISTS idx_mail_campaign_recipients_status ON mail_campaign_recipients(campaign_id, status)',
];

export const mailPresets = [
  {
    id: 'preset-feature',
    name: '新機能のお知らせ',
    subject: '【TASUKI】新しい機能のご案内',
    body: 'いつもTASUKIをご利用いただき、ありがとうございます。\n\nこのたび、新しい機能をご用意しました。\nログイン後の設定画面から、ご自身のペースでご確認ください。\n\nご不明な点は、このメールへの返信でもお問い合わせいただけます。',
    ctaLabel: 'LINE連携を設定する',
    ctaUrl: `${serviceUrl}/settings/line`,
  },
  {
    id: 'preset-newsletter',
    name: 'メルマガ',
    subject: '【TASUKI】運営からのお知らせ',
    body: 'いつもTASUKIをご利用いただき、ありがとうございます。\n\n運営からのお知らせです。\n\n（ここに、お伝えしたい内容を書いてください）',
    ctaLabel: '',
    ctaUrl: '',
  },
];

export async function ensureMailSchema() {
  await env.DB.batch(mailStatements.map((sql) => env.DB.prepare(sql)));
  // 1件でも残っていれば足さない。削除したテンプレートを、再起動のたびに戻さないため。
  const existing = await env.DB.prepare('SELECT COUNT(*) AS n FROM mail_templates').first<{ n: number }>();
  if (Number(existing?.n ?? 0) > 0) return;
  const now = new Date().toISOString();
  await env.DB.batch(mailPresets.map((preset) => env.DB.prepare(
    `INSERT INTO mail_templates (id, name, subject, body, cta_label, cta_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(preset.id, preset.name, preset.subject, preset.body, preset.ctaLabel, preset.ctaUrl, now, now)));
}
