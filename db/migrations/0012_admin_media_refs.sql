-- 管理画面で差し替えた世代だけを参照する。既存のR2オブジェクトとレコードは移動しない。
CREATE TABLE IF NOT EXISTS admin_media_refs (
  record_id TEXT NOT NULL, slot_group TEXT NOT NULL, version INTEGER NOT NULL, keys_json TEXT NOT NULL,
  PRIMARY KEY (record_id, slot_group)
);

-- R2 と D1 の処理が部分的に成功した場合、未削除ファイルを運用担当が確認するための非公開表。
CREATE TABLE IF NOT EXISTS admin_media_cleanup (
  object_key TEXT PRIMARY KEY, failed_at TEXT NOT NULL
);
