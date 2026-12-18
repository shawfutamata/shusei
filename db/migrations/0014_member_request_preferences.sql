-- 適用は明示承認後のみ。会員削除時は同期データも消す。
CREATE TABLE IF NOT EXISTS member_request_preferences (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  revision INTEGER NOT NULL CHECK (revision > 0),
  viewed_ids TEXT NOT NULL CHECK (json_valid(viewed_ids) AND json_type(viewed_ids) = 'array' AND json_array_length(viewed_ids) <= 30),
  favorite_ids TEXT NOT NULL CHECK (json_valid(favorite_ids) AND json_type(favorite_ids) = 'array' AND json_array_length(favorite_ids) <= 40),
  first_enabled_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (enabled = 1 OR (viewed_ids = '[]' AND favorite_ids = '[]'))
);
