CREATE TABLE IF NOT EXISTS admin_history_annotations (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  record_kind TEXT NOT NULL,
  record_ref TEXT NOT NULL CHECK(length(record_ref) = 64),
  created_at TEXT NOT NULL,
  actor_member_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('correct','hide','restore')),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 400),
  correction TEXT NOT NULL DEFAULT '',
  CHECK((action = 'correct' AND length(trim(correction)) BETWEEN 1 AND 2000)
    OR (action IN ('hide','restore') AND correction = ''))
);
-- @admin-history-statement
CREATE INDEX IF NOT EXISTS admin_history_annotations_ref ON admin_history_annotations(record_kind, record_ref, seq DESC);
-- @admin-history-statement
CREATE TRIGGER IF NOT EXISTS admin_history_annotations_no_update BEFORE UPDATE ON admin_history_annotations BEGIN SELECT RAISE(ABORT, 'history_annotations_append_only'); END;
-- @admin-history-statement
CREATE TRIGGER IF NOT EXISTS admin_history_annotations_no_delete BEFORE DELETE ON admin_history_annotations BEGIN SELECT RAISE(ABORT, 'history_annotations_append_only'); END;
