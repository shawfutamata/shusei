-- TASUKI 名刺（business_cards）
--
-- このファイルを適用しても、本番D1は変わらない。リポジトリに置いてあるだけ。
-- 本番への実行はしない。アプリを公開したあと、起動時の ensureDatabase()
-- （db/data.ts）が同じ CREATE TABLE IF NOT EXISTS を入れる。
-- 既に表がある環境では、何もしない。

CREATE TABLE IF NOT EXISTS business_cards (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES members(id),
  name TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  position_title TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT '',
  exchange_date TEXT NOT NULL,
  image_key TEXT NOT NULL,
  image_content_type TEXT NOT NULL,
  image_version INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_business_cards_owner_date ON business_cards(owner_id, exchange_date);
CREATE INDEX IF NOT EXISTS idx_business_cards_owner_favorite ON business_cards(owner_id, is_favorite);
