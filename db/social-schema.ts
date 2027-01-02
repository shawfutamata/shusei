// Additive. The existing database initializer owns all runtime migrations.
export const socialStatements = [
  `CREATE TABLE IF NOT EXISTS social_images (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, mime TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS social_posts (id TEXT PRIMARY KEY, author_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, image_id TEXT REFERENCES social_images(id) ON DELETE SET NULL, visibility TEXT NOT NULL CHECK(visibility IN ('members','public')), status TEXT NOT NULL CHECK(status IN ('draft','published','hidden','deleted')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS social_reactions (post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, emoji TEXT NOT NULL, PRIMARY KEY(post_id,member_id,emoji))`,
  `CREATE TABLE IF NOT EXISTS social_follows (follower_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, author_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, PRIMARY KEY(follower_id,author_id))`,
  `CREATE TABLE IF NOT EXISTS social_comments (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, author_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS social_reports (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, comment_id TEXT NOT NULL DEFAULT '', reporter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL, UNIQUE(post_id,comment_id,reporter_id))`,
  `CREATE TABLE IF NOT EXISTS social_features (id TEXT PRIMARY KEY, title TEXT NOT NULL, subtitle TEXT NOT NULL, image_id TEXT REFERENCES social_images(id) ON DELETE SET NULL, post_ids TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS social_posts_feed ON social_posts(status,created_at DESC,id DESC)',
  'CREATE INDEX IF NOT EXISTS social_posts_author ON social_posts(author_id,status,created_at DESC)',
  'CREATE INDEX IF NOT EXISTS social_comments_post ON social_comments(post_id,created_at)',
  'CREATE INDEX IF NOT EXISTS social_reports_status ON social_reports(status,created_at)',
];
