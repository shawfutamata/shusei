// 既存の会員IDは変えず、LINEだけを後から取り外せるよう別の表で持つ。
export const lineStatements = [
  // 1通限定の独立試験。個人識別子を持たず、削除連鎖や設定変更で枠を再生しない。
  `CREATE TABLE IF NOT EXISTS line_one_notice_budget (
    test_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('unknown','accepted','failed')),
    closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1))
  )`,
  // テスト予算は解除・退会・期限切れでも復活させない。LINE由来識別子や秘密を保存しない。
  `CREATE TABLE IF NOT EXISTS line_test_budget (
    test_id TEXT PRIMARY KEY, owner_member_id TEXT NOT NULL, linked_at TEXT NOT NULL, authorization_revision TEXT NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0, slot1 TEXT NOT NULL DEFAULT 'unused', slot2 TEXT NOT NULL DEFAULT 'unused',
    retry1 TEXT NOT NULL, retry2 TEXT NOT NULL,
    CHECK(slot1 IN ('unused','accepted','unknown','failed')), CHECK(slot2 IN ('unused','accepted','unknown','failed'))
  )`,
  // 退会時はTASUKI側の識別子も消し、消費済み枠と永久閉鎖だけ残す。
  `CREATE TRIGGER IF NOT EXISTS line_test_owner_erasure AFTER DELETE ON members BEGIN
    UPDATE line_test_budget SET owner_member_id='',linked_at='',authorization_revision='',closed=1 WHERE owner_member_id=OLD.id;
  END`,
  `CREATE TABLE IF NOT EXISTS line_accounts (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    provider_id TEXT NOT NULL, line_user_id TEXT NOT NULL, display_name TEXT NOT NULL DEFAULT '',
    linked_at TEXT NOT NULL,
    -- 旧実装との互換列。友だち状態は保存せず、常に0のままにする。
    friend INTEGER NOT NULL DEFAULT 0, friend_updated_at INTEGER NOT NULL DEFAULT 0,
    notify_message INTEGER NOT NULL DEFAULT 0, notify_offer INTEGER NOT NULL DEFAULT 0,
    consent_at TEXT NOT NULL DEFAULT '', consent_version TEXT NOT NULL,
    UNIQUE(provider_id, line_user_id)
  )`,
  // 通常のLINE解除でも試験を終了し、再連携で残枠を復活させない。
  `CREATE TRIGGER IF NOT EXISTS line_test_unlink AFTER DELETE ON line_accounts BEGIN
    UPDATE line_test_budget SET owner_member_id='',linked_at='',authorization_revision='',closed=1 WHERE owner_member_id=OLD.member_id;
  END`,
  `CREATE TABLE IF NOT EXISTS line_authorizations (
    member_id TEXT PRIMARY KEY REFERENCES line_accounts(member_id) ON DELETE CASCADE,
    provider_id TEXT NOT NULL, channel_id TEXT NOT NULL, subject TEXT NOT NULL,
    ciphertext TEXT NOT NULL, iv TEXT NOT NULL, key_version TEXT NOT NULL,
    expires_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', revision TEXT NOT NULL,
    checked_at INTEGER NOT NULL DEFAULT 0, deauthorize_lease_until INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS line_data_origins (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    email_from_line INTEGER NOT NULL DEFAULT 0, name_from_line INTEGER NOT NULL DEFAULT 0,
    data_consent_version TEXT NOT NULL, data_consent_at TEXT NOT NULL,
    email_notice_consent INTEGER NOT NULL DEFAULT 0, email_notice_consent_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS line_privacy_codes (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE, purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, requested_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
  )`,
  // 本人が入力した登録情報はLINE認証が揃うまで会員情報へ移さない。確認コード列は旧行互換のため残す。
  `CREATE TABLE IF NOT EXISTS line_signup_drafts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, invite TEXT NOT NULL DEFAULT '',
    mail_consent INTEGER NOT NULL DEFAULT 0, consent_version TEXT NOT NULL, consent_at TEXT NOT NULL,
    browser_hash TEXT NOT NULL, code_hash TEXT NOT NULL, code_expires_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, requested_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    verified_at INTEGER NOT NULL DEFAULT 0, consumed_at INTEGER NOT NULL DEFAULT 0,
    -- アプリ起点の登録だけ照合値を残す。LIFFで元ブラウザのCookieが消えても、完了後にアプリへ戻す。
    app_state TEXT NOT NULL DEFAULT ''
  )`,
  // LINEアプリへ切り替わると元ブラウザのCookieが届かない。平文チケットは渡さずハッシュだけ残す。
  `CREATE TABLE IF NOT EXISTS line_signup_handoffs (
    token_hash TEXT PRIMARY KEY, draft_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL, consumed_at INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS line_signup_handoffs_draft ON line_signup_handoffs(draft_id)`,
  // 未連携LINEでログインした人を、再認証なしで新規登録へ渡す。平文チケットとaccess tokenは残さない。
  `CREATE TABLE IF NOT EXISTS line_login_signup_pending (
    token_hash TEXT PRIMARY KEY, subject TEXT NOT NULL, ciphertext TEXT NOT NULL, iv TEXT NOT NULL,
    key_version TEXT NOT NULL, expires_in INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL, consumed_at INTEGER NOT NULL DEFAULT 0, app_state TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS line_login_signup_pending_expires ON line_login_signup_pending(expires_at)`,
  `CREATE TABLE IF NOT EXISTS line_privacy_grants (
    token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS line_oauth_flows (
    state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL,
    mode TEXT NOT NULL, member_id TEXT NOT NULL DEFAULT '', session_hash TEXT NOT NULL DEFAULT '',
    return_to TEXT NOT NULL, draft_id TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS line_sessions (
    token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS line_webhook_events (
    event_id TEXT PRIMARY KEY, received_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS line_notification_outbox (
    event_key TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    provider_id TEXT NOT NULL, line_user_id TEXT NOT NULL, consent_version TEXT NOT NULL,
    kind TEXT NOT NULL, message_text TEXT NOT NULL, retry_key TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0, available_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, accepted_at INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS line_outbox_pending ON line_notification_outbox(status, available_at)`,
];
