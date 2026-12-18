CREATE TABLE IF NOT EXISTS admin_record_audit (
  id TEXT PRIMARY KEY,
  recorded_at TEXT NOT NULL,
  finished_at TEXT,
  actor_member_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  record_kind TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('started','succeeded','not_confirmed','cleanup_pending'))
);
CREATE INDEX IF NOT EXISTS admin_record_audit_by_time ON admin_record_audit(recorded_at DESC);
