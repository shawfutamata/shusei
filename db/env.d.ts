declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    MEETING_ANALYSIS_QUEUE: Queue<{jobId:string}>;
    MEETING_AI: { run(model: string, inputs: { messages: { role: string; content: string }[]; max_tokens: number; temperature: number }): Promise<unknown> };
    AVATARS: R2Bucket;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    VAPID_SUBJECT: string;
    AUTH_CODE_PEPPER: string;
    RESEND_API_KEY: string;
    AUTH_FROM_EMAIL: string;
    REVIEW_AUTH_EMAIL: string;
    REVIEW_AUTH_CODE: string;
    // LINEは明示的に有効化するまで既存認証・通知に影響しない。
    LINE_NOTIFY_CRON_TOKEN: string;
    // 一度きりの運営本人限定テスト。一般公開フラグは全てfalseを維持。
    LINE_TEST_MEMBER_ID: string;
    LINE_ONE_NOTICE_MEMBER_ID?: string;
    LINE_ONE_NOTICE_STARTED_AT?: string;
    LINE_ONE_NOTICE_EXPIRES_AT?: string;
    LINE_LINK_CHECK_MEMBER_ID: string;
    LINE_LINK_CHECK_STARTED_AT: string;
    LINE_LINK_CHECK_EXPIRES_AT: string;
    TASUKI: Fetcher;
    LINE_TOKEN_ENCRYPTION_KEY: string;
    LINE_TOKEN_KEY_VERSION: string;
    LINE_DATA_POLICY_READY: string;
    ACCOUNT_ERASURE_ENABLED: string;
    REQUEST_PREFERENCES_SYNC_ENABLED?: string;
    LINE_LOGIN_ENABLED: string;
    LINE_SIGNUP_ENABLED: string;
    MOBILE_REGISTRATION_ENABLED?: string;
    MOBILE_LINE_PREFILL_ENABLED?: string;
    LINE_NOTIFICATIONS_ENABLED: string;
    LINE_LOGIN_CHANNEL_ID: string;
    LINE_LOGIN_CHANNEL_SECRET: string;
    LINE_PROVIDER_ID: string;
    LINE_MESSAGING_PROVIDER_ID: string;
    LINE_MESSAGING_CHANNEL_TOKEN: string;
    LINE_MESSAGING_CHANNEL_SECRET: string;
    LINE_BOT_USER_ID: string;
    LINE_OFFICIAL_ACCOUNT_ID: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    // Stripe。Web専用。アプリからは決済に触れない（App Store 3.1.1）。
    STRIPE_SECRET_KEY: string;
    STRIPE_ADMIN_READ_KEY?: string; // 管理画面用。Stripeの閲覧権限だけを持つ別キー。
    STRIPE_ADMIN_SIMULATION?: string; // ローカル開発時の架空データ演習。Stripeには接続しない。
    STRIPE_WEBHOOK_SECRET: string;
    STRIPE_PRICE_STANDARD: string;
    // 年払い。設定していなければ、画面に年払いの選択肢が出ない。
    STRIPE_PRICE_STANDARD_YEAR: string;
    // トップバナーの出稿枠（1回きりの支払い）。未設定なら出稿の申し込みが出ない。
    STRIPE_PRICE_AD_SLOT: string;
    // 運営のメールアドレス（カンマ区切り）。**これが唯一の情報源。**
    // 管理画面に入れる人であり、課金なしでスタンダード相当を使える人であり、
    // ランクが最上位で固定される人でもある（app/admin-emails.ts）。
    // **空なら誰も当てはまらない。** 設定を忘れたときに素通りさせないため。
    ADMIN_EMAILS: string;
    // 毎日のバックアップを外から起こすための合言葉。
    // `npx wrangler secret put BACKUP_TOKEN` で入れる。
    // **空なら自動実行の道は開かない**（管理画面からは今までどおり取れる）。
    BACKUP_TOKEN: string;
  }
}

// Viteが差し込む値。`DEV` は本番ビルドで false のリテラルに置き換わるので、
// 手元専用の経路（/api/dev/signin など）はビルド時に丸ごと消える。
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
