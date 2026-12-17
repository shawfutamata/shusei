-- TASUKI お知らせ・メルマガ
--
-- 本番への適用は、コードの公開とは別に行う。このファイルだけでは本番は変わらない。
-- アプリを公開したあとも、起動時の ensureDatabase()（db/data.ts と db/mail-schema.ts）が
-- 同じ変更を冪等に入れる。先に表だけ用意したいときは、下の手順を使う。
--
-- 冪等に適用する（列が既にあれば ALTER を飛ばす）:
--   node scripts/apply-mail-migration.mjs --local
--   MAIL_MIGRATION_CONFIRM=production node scripts/apply-mail-migration.mjs --remote
--
-- 表・索引・初期テンプレートは、このファイルをそのまま流しても同じ結果になる。
-- 会員列の ALTER だけは、SQLite が「列がある」と失敗する。手順スクリプトが有無を見てから実行する。

CREATE TABLE IF NOT EXISTS mail_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  cta_label TEXT NOT NULL DEFAULT '',
  cta_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mail_campaigns (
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
);

CREATE TABLE IF NOT EXISTS mail_campaign_recipients (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider_message_id TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  sent_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_mail_campaigns_status ON mail_campaigns(status, scheduled_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_campaign_recipients_once ON mail_campaign_recipients(campaign_id, member_id);
CREATE INDEX IF NOT EXISTS idx_mail_campaign_recipients_status ON mail_campaign_recipients(campaign_id, status);

INSERT OR IGNORE INTO mail_templates (id, name, subject, body, cta_label, cta_url, created_at, updated_at) VALUES
  ('preset-feature', '新機能のお知らせ', '【TASUKI】新しい機能のご案内',
   'いつもTASUKIをご利用いただき、ありがとうございます。' || char(10) || char(10) ||
   'このたび、新しい機能をご用意しました。' || char(10) ||
   'ログイン後の設定画面から、ご自身のペースでご確認ください。' || char(10) || char(10) ||
   'ご不明な点は、このメールへの返信でもお問い合わせいただけます。',
   'LINE連携を設定する', 'https://tasuki.club/settings/line', '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z'),
  ('preset-newsletter', 'メルマガ', '【TASUKI】運営からのお知らせ',
   'いつもTASUKIをご利用いただき、ありがとうございます。' || char(10) || char(10) ||
   '運営からのお知らせです。' || char(10) || char(10) ||
   '（ここに、お伝えしたい内容を書いてください）',
   '', '', '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z');

-- @column mail_on_newsletter
-- 既存の有効会員は、列の既定値 1 でお知らせ・メルマガを受け取る。
ALTER TABLE members ADD COLUMN mail_on_newsletter INTEGER NOT NULL DEFAULT 1;
