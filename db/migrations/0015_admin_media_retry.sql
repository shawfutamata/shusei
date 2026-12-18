-- 0012 の「即時削除を再試行しても失敗した実体」だけを処理する。
-- 起動・GETでは適用しない。スケジューラーを有効化する前に、承認後に一度だけ適用する。
ALTER TABLE admin_media_cleanup ADD COLUMN retry_status TEXT NOT NULL DEFAULT 'queued'
  CHECK(retry_status IN ('queued','working','recovered','blocked_referenced','manual_required','exhausted'));
ALTER TABLE admin_media_cleanup ADD COLUMN retry_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_media_cleanup ADD COLUMN retry_after_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_media_cleanup ADD COLUMN retry_lease_id TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_media_cleanup ADD COLUMN retry_lease_until_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_media_cleanup ADD COLUMN retry_intent_id TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_media_cleanup ADD COLUMN retry_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_media_cleanup ADD COLUMN retry_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_media_cleanup ADD COLUMN retry_finished_at TEXT;
CREATE INDEX IF NOT EXISTS admin_media_cleanup_due
  ON admin_media_cleanup(retry_status, retry_after_ms, retry_lease_until_ms, failed_at);
