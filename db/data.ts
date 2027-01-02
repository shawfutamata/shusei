import { env } from 'cloudflare:workers';
import { adImageObjectKey, deleteMediaRefs, mediaRefsInstalled, newMediaVersion, refWrite, removeMediaObjects, requestMediaObjectKeys, requestPhotoKeys, requestVideoObjectKey } from './admin-media-storage';
import { socialStatements } from './social-schema';
import { getProfileDesign, profileDesignKeys } from './profile-design';
import type { ProfileDesign } from '@/app/profile-design';
import { recordFollowPublication, type FollowNoticeKind } from './follow-notifications';
import { lineStatements } from './line-schema';
import { ensureMailSchema } from './mail-schema';
import { sendLineNotice } from './line-notifications';
import { lineEmailNoticeAllowed } from './line-email-consent';
import { buildPushPayload, type PushSubscription } from '@block65/webcrypto-web-push';
import type { SessionUser } from '@/app/session-user';
import { cleanFacebookUrl } from '@/app/social-links';
import { serviceName, serviceUrl } from '@/app/brand';
import { isMobileAppState, openMobileOAuthPayload, sealMobileOAuthPayload } from '@/app/mobile-oauth';
import { FEEDBACK_PER_DAY, type FeedbackCategory } from '@/app/feedback-options';
import { type RequestReportReason } from '@/app/request-policy';
import { AD_DESCRIPTION_MAX, AD_RESERVATION_MINUTES, AD_TITLE_MAX, DEFAULT_PLACEMENT, placementSlots } from '@/app/ad-options';
import { UNLIMITED, bonusPlan, campaignPlan, can, contractedPlan, currentPlan, extendedPlanEnd, hasPaidContract, isPaid, limits, planLimits, remainingRequests, toBillingCycle, toPlan, type BillingCycle, type Plan, type PlanState } from '@/app/entitlements';
import { adGacha, consolationPrize, drawPrize, gachaOpen, gachaSeason, giftExpiryFrom, jstDate, jstMonth, previousDay } from '@/app/gacha';
import { AD_DAYS_AHEAD_ALL, AD_MAX_DAYS_ALL, EXTEND_DAYS, MAX_LEVEL, canExtendRequest, canPostVideo, descriptionLimit, levelFor, notifyIndustryLimit, photoLimit, rankName, rankThresholds } from '@/app/rank-perks';
import { isAdminEmail, isReviewLoginEmail, reviewLoginConfigured } from '@/app/admin-emails';
import { membershipBenefitLevel, LEGACY_BENEFIT_CUTOFF } from '@/app/membership-perks';
import { effectivePlanState, isPlanOverridden } from '@/app/effective-plan';
import { freeCampaign } from '@/app/campaign';
import { isIndustry, matchesIndustry, splitIndustryLabels } from '@/app/industry-options';
import { industryKeywordMatches } from '@/app/industry-keywords';
import { UNLIMITED_LISTING_DEADLINE, isUnlimitedListingDeadline } from '@/app/listing-deadline';
import { MESSAGE_IMAGE_DAYS } from '@/app/message-options';
import { toBudgetBand } from '@/app/budget-options';
import type { WorkIntent } from '@/app/work-intent';
import { readRecommendationKeywords, type RecommendationKeywords } from '@/app/recommendation-keywords';
import { scoreMemberKeyword } from '@/app/board-search';

export type BoardRequest = {
  id: string;
  /** 一覧に出す小さい画像。無ければ空。業種アイコンを出す。 */
  thumbUrl: string;
  /** 詳細で出す大きい画像。無ければ空。 */
  imageUrl: string;
  /** 2枚目以降を含めた、詳細用の画像すべて。1枚だけなら imageUrl と同じ1件。 */
  imageUrls: string[];
  /** 付いている動画。無ければ空。1本まで。 */
  videoUrl: string;
  category: 'project' | 'collaboration' | 'consultation';
  workIntent?: WorkIntent;
  title: string;
  description: string;
  budgetLabel: string;
  /** 予算の帯。絞り込みに使う。決めていない古い投稿は空。 */
  budgetBand: string;
  area: string;
  industryTags: string[];
  /** 投稿者が書いた具体キーワード。空なら業種と本文だけで照合する。 */
  keywords: string[];
  deadline: string;
  status: string;
  createdAt: string;
  /** 自分がこの案件へ出した紹介の数。中身は出さない（本人と投稿者だけのもの）。 */
  myIntroCount: number;
  /** 注目ピンでいちばん上に出している期限。空なら普通の並び。 */
  pinnedUntil: string;
  /** 募集を延長した日時。1件につき1回まで。空ならまだ使っていない。 */
  extendedAt: string;
  /** 業種別プロモーションで、この業種の一覧では先頭に出す。 */
  promoIndustry: string;
  promoUntil: string;
  /** 自分の投稿かどうか。延長やピンのボタンを出すかの判断に使う。 */
  mine: boolean;
  authorName: string;
  authorCompany: string;
  authorVenue: string;
  authorPositionTitle: string;
  authorBusinessArea: string;
  authorRevenueBand: string;
  authorAvatarUrl: string;
  authorFacebookUrl: string;
  /** 届いたオファーとリファラルの合計。 */
  introCount: number;
  /** 自社で請け負う「オファー」の数。 */
  offerCount: number;
  /** 知り合いをつなぐ「リファラル」の数。 */
  referralCount: number;
  /**
   * 見本の投稿か。**本物の会員の投稿ではない。**
   * 旧データとの互換性のため残す。通常の掲示板には保存済みの投稿だけを返す。
   */
  sample: boolean;
};

export type MemberStats = {
  /** 自分の会員ID。「これは自分あてのやり取りか」を画面で見分けるのに使う。 */
  memberId: string;
  /**
   * 人が読める会員番号。**お問い合わせのときに伝えてもらうためのもの。**
   * 中の処理は memberId で動いていて、こちらは呼び名にすぎない（app/brand.ts）。
   */
  memberNo: number;
  displayName: string;
  /** お名前のふりがな。会員が自分で入れる。 */
  nameKana: string;
  venue: string;
  company: string;
  /** 会社名のふりがな。 */
  companyKana: string;
  positionTitle: string;
  businessArea: string;
  primaryIndustry: string;
  industries: string[];
  notifyIndustries: string[];
  annualRevenueBand: string;
  facebookUrl: string;
  /** 自社のPR。プロフィールを開いた人に見える。 */
  companyPr: string;
  avatarUrl: string;
  introCount: number;
  receivedIntroCount: number;
  /**
   * 招待して**実際に参加した**仲間の人数。ランクはこの数で上がる。
   *
   * 登録しただけの人ではなく、運営が確認して利用中になった人だけを数える。
   * 登録だけで上がると、自分でいくつも登録してランクを作れてしまうため。
   */
  inviteCount: number;
  dealCount: number;
  rank: string;
  level: number;
  nextRankAt: number;
  plan: Plan;
  paid: boolean;
  /**
   * 契約ではなく**運営の特典として**スタンダードになっているか。
   * 画面はこれを見て「（管理者特典）」と書き、購入のボタンを出さない。
   * 運営に「このプランにする」を見せても、押す先が無いため。
   */
  adminPlan: boolean;
  /** 契約しているプラン。招待特典が切れたらここへ戻る。 */
  contractedPlan: Plan;
  /** 招待特典で開いているプラン。無ければ free。 */
  bonusPlan: Plan;
  bonusPeriodEnd: string;
  planPeriodEnd: string;
  /** 開設キャンペーン中か。画面はこれを見て、購入のボタンを出さない。 */
  campaignPlan: boolean;
  /** キャンペーンの終わり（YYYY-MM-DD）。動いていないときは空。 */
  campaignUntil: string;
  requestsThisMonth: number;
  requestLimit: number;
  /** 利用規約と禁止事項へ同意した日時。登録時の記録で、投稿のたびに聞き直さない。 */
  termsAgreedAt: string;
};

export type OfferKind = 'referral' | 'self';

/**
 * オファーの宛先。案件か、広告か。
 *
 * 表は分けてある（`ad_introductions`）が、**画面と型は同じもの**として扱う。
 * 受け取る人にとっては、どちらも「自分あてに届いたオファー」でしかない。
 */
export type OfferSource = 'request' | 'ad';
export type OfferTargetCategory = 'project' | 'collaboration' | 'consultation' | 'ad';

/**
 * 広告へのオファーのIDに付ける印。
 *
 * 表が分かれているので、やり取りのAPIはどちらのIDか見分けられないといけない。
 * 印を付けておけば、**画面もAPIも1本のまま**で両方を扱える。
 */
export const AD_OFFER_PREFIX = 'ad:';

/**
 * 会員どうしのじかのやり取りの印。**やり取りの相手のIDを続けて書く**
 * （`dm:<相手のID>`）。オファーのように1件ごとのIDを持たないので、
 * 「誰と話しているか」がそのまま宛先になる。
 */
export const DIRECT_PREFIX = 'dm:';

/** 2人ぶんの鍵。**どちらから始めても同じ値**になるよう、小さい順に並べる。 */
export function directPairKey(a: string, b: string) {
  return [a, b].sort().join('|');
}

export type ReceivedIntroduction = {
  id: string;
  requestId: string;
  requestTitle: string;
  requestCategory: OfferTargetCategory;
  /** 案件に届いたのか、広告に届いたのか。画面の言い回しを変えるのに使う。 */
  source: OfferSource;
  /** 知り合いの紹介か、自社で請け負う（受注）か。 */
  kind: OfferKind;
  /**
   * 中身を見せていないかどうか。無料プランの人には true で返し、
   * **名前や理由は空にして送る**。画面で隠すだけだと、通信を覗けば読めてしまう。
   */
  locked: boolean;
  personName: string;
  personCompany: string;
  relationship: string;
  fitReason: string;
  status: string;
  createdAt: string;
  introducerName: string;
  introducerCompany: string;
  introducerVenue: string;
  introducerAvatarUrl: string;
  introducerFacebookUrl: string;
};

export type IntroductionMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderName: string;
  senderAvatarUrl: string;
  /** 自分が書いたものか。吹き出しを左右に分けるのに使う。 */
  mine: boolean;
  /**
   * 付いている画像のURL。無ければ空。
   * **期限を過ぎたものも空になる**（下の `imageExpired` で見分ける）。
   */
  imageUrl: string;
  /** 画像は付いていたが、保存の期限を過ぎている。 */
  imageExpired: boolean;
};


/** メッセージの画像の置き場。**会員の写真と同じバケット**（R2は1つで足りる）。 */
export function messageImageKey(messageId: string) {
  return `message-images/${messageId}`;
}

/** 画像の期限が切れているか。送った日から数える。 */
function messageImageExpired(createdAt: string) {
  return Date.now() - Date.parse(createdAt) > MESSAGE_IMAGE_DAYS * 86400_000;
}

/** 3つの表から読んだ行を、画面が使う形に揃える。**3か所で同じことを書かない。** */
type MessageRow = {
  id: string; body: string; createdAt: string; senderId: string; imageKey: string;
  senderName: string; senderAvatarKey: string; senderAvatarVersion: number;
};

function toMessages(rows: MessageRow[], userId: string): IntroductionMessage[] {
  return rows.map(({ senderId, senderAvatarKey, senderAvatarVersion, imageKey, ...row }) => {
    const expired = Boolean(imageKey) && messageImageExpired(row.createdAt);
    return {
      ...row,
      senderAvatarUrl: avatarUrl(senderId, senderAvatarKey, senderAvatarVersion),
      mine: senderId === userId,
      imageUrl: imageKey && !expired ? `/api/messages/${encodeURIComponent(row.id)}/image${imageKey.includes('/admin-') ? `?v=${encodeURIComponent(imageKey.split('/').at(-1) ?? '')}` : ''}` : '',
      imageExpired: expired,
    };
  });
}

/** 自分が出した紹介。相手（投稿者）とやり取りするために返す。 */
export type SentIntroduction = {
  id: string;
  requestId: string;
  requestTitle: string;
  requestCategory: OfferTargetCategory;
  source: OfferSource;
  kind: OfferKind;
  personName: string;
  personCompany: string;
  relationship: string;
  fitReason: string;
  createdAt: string;
  authorName: string;
  authorCompany: string;
  authorVenue: string;
  authorAvatarUrl: string;
  authorFacebookUrl: string;
  messageCount: number;
};

export type AttendancePerson = {
  id: string;
  eventId: string;
  personName: string;
  company: string;
  note: string;
  isImportant: boolean;
  meetingDate: string;
  meetingName: string;
  venue: string;
};

export type AttendanceEvent = {
  id: string;
  meetingDate: string;
  meetingName: string;
  venue: string;
  createdAt: string;
  people: AttendancePerson[];
};

export type MembershipStatus = 'invited' | 'active' | 'past_due' | 'canceled';
export type MembershipAccess = {
  status: MembershipStatus;
  source: 'direct_contract' | 'organization_contract';
  currentPeriodEnd: string;
  organizationId: string;
  canUseApp: boolean;
};

const statements = [
  `CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    name_kana TEXT NOT NULL DEFAULT '',
    venue TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    company_kana TEXT NOT NULL DEFAULT '',
    position_title TEXT NOT NULL DEFAULT '',
    -- バッヂは廃止。列は残す（消すと既存のDBと食い違い、起動が壊れる）。誰も読み書きしない。
    badge TEXT NOT NULL DEFAULT '',
    business_area TEXT NOT NULL DEFAULT '',
    primary_industry TEXT NOT NULL DEFAULT '',
    industries_json TEXT NOT NULL DEFAULT '[]',
    notify_industries TEXT NOT NULL DEFAULT '[]',
    recommendation_keywords TEXT NOT NULL DEFAULT '{}',
    annual_revenue_band TEXT NOT NULL DEFAULT '',
    membership_status TEXT NOT NULL DEFAULT 'active',
    membership_source TEXT NOT NULL DEFAULT 'direct_contract',
    membership_period_end TEXT NOT NULL DEFAULT '',
    organization_id TEXT NOT NULL DEFAULT '',
    avatar_key TEXT NOT NULL DEFAULT '',
    avatar_version INTEGER NOT NULL DEFAULT 0,
    intro_count INTEGER NOT NULL DEFAULT 0,
    deal_count INTEGER NOT NULL DEFAULT 0,
    -- ポイントは廃止。列は残す（消すと既存のDBと食い違い、起動が壊れる）。誰も読み書きしない。
    -- 溜めても使い道が無く、ランクは招待した人数で決まる（app/rank-perks.ts）。
    points INTEGER NOT NULL DEFAULT 0,
    invite_code TEXT NOT NULL DEFAULT '',
    invited_by TEXT NOT NULL DEFAULT '',
    activated_at TEXT NOT NULL DEFAULT '',
    plan TEXT NOT NULL DEFAULT 'free',
    plan_period_end TEXT NOT NULL DEFAULT '',
    plan_source TEXT NOT NULL DEFAULT '',
    facebook_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  // 案件へのコメント。**最初のひとことだけ会員みんなに見える。**
  // 2通目からは投稿者とその人だけの1本になる（thread_with で束ねる）。
  // 込み入った話や金額の話が公開の場に出てしまうのを避けつつ、掲示板が
  // にぎわって見える入口は残すため。
  `CREATE TABLE IF NOT EXISTS request_comments (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES requests(id),
    member_id TEXT NOT NULL REFERENCES members(id),
    thread_with TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL DEFAULT 'public',
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS referral_credits (
    id TEXT PRIMARY KEY,
    inviter_id TEXT NOT NULL REFERENCES members(id),
    invitee_id TEXT NOT NULL UNIQUE REFERENCES members(id),
    status TEXT NOT NULL DEFAULT 'earned',
    earned_at TEXT NOT NULL,
    applied_month TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL REFERENCES members(id),
    category TEXT NOT NULL,
    work_intent TEXT NOT NULL DEFAULT 'seek-work',
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    budget_label TEXT NOT NULL,
    budget_band TEXT NOT NULL DEFAULT '',
    area TEXT NOT NULL,
    industry_tags TEXT NOT NULL DEFAULT '[]',
    keywords TEXT NOT NULL DEFAULT '[]',
    deadline TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    image_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  // 例会からTASUKIへ移った行動だけを記録する。自動入力された会社情報は利用開始に数えない。
  `CREATE TABLE IF NOT EXISTS member_product_events (
    member_id TEXT NOT NULL REFERENCES members(id),
    event_name TEXT NOT NULL,
    context TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    last_occurred_at TEXT NOT NULL,
    PRIMARY KEY(member_id,event_name,context)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_member_product_events_name_time ON member_product_events(event_name,occurred_at)',
  `CREATE TABLE IF NOT EXISTS ad_slots (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    month TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    link_url TEXT NOT NULL DEFAULT '',
    image_version INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'reserved',
    stripe_session_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ad_daily (
    ad_id TEXT NOT NULL REFERENCES ad_slots(id),
    date TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (ad_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    category TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS request_reports (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES requests(id),
    reporter_id TEXT NOT NULL REFERENCES members(id),
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL,
    UNIQUE(request_id, reporter_id)
  )`,
  `CREATE TABLE IF NOT EXISTS member_blocks (
    blocker_id TEXT NOT NULL REFERENCES members(id),
    blocked_id TEXT NOT NULL REFERENCES members(id),
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  )`,
  `CREATE TABLE IF NOT EXISTS member_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES members(id),
    target_kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    target_member_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL,
    UNIQUE(reporter_id, target_kind, target_id)
  )`,
  `CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    immediate INTEGER NOT NULL DEFAULT 0,
    retained_reasons TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT NOT NULL DEFAULT '',
    admin_note TEXT NOT NULL DEFAULT ''
  )`,
  // 会員が「こんな仕事・業種ができる人を探しています」と運営へ伝えるアンケート。
  // 掲示板へ公開する案件とは分け、自会場の会員を個別に紹介するために使う。
  `CREATE TABLE IF NOT EXISTS matching_surveys (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    title TEXT NOT NULL,
    industry_tags TEXT NOT NULL DEFAULT '[]',
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS survey_introductions (
    id TEXT PRIMARY KEY,
    survey_id TEXT NOT NULL REFERENCES matching_surveys(id),
    member_id TEXT NOT NULL REFERENCES members(id),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS introductions (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES requests(id),
    introducer_id TEXT NOT NULL REFERENCES members(id),
    person_name TEXT NOT NULL,
    person_company TEXT NOT NULL,
    relationship TEXT NOT NULL,
    fit_reason TEXT NOT NULL,
    consent_confirmed INTEGER NOT NULL,
    -- 'referral'＝知り合いを紹介（無料）／'self'＝自社で請け負う＝受注（有料）
    kind TEXT NOT NULL DEFAULT 'referral',
    status TEXT NOT NULL DEFAULT 'proposed',
    -- ポイントは廃止。列は残すが、書き込みはしない（既定値のまま入る）。
    points_awarded INTEGER NOT NULL DEFAULT 10,
    created_at TEXT NOT NULL
  )`,
  // 紹介1件ごとの、投稿者と紹介者だけのやり取り。
  // 案件のコメント欄（request_comments）は会員みんなが読めるが、
  // こちらは**2人しか読めない**。紹介の中身は他の会員に見せないため。
  // 広告へのオファー。**案件へのオファーと別の表にしてある。**
  // introductions.request_id は requests への外部キーで、D1はこれを実際に
  // 強制する（広告のIDを入れると FOREIGN KEY constraint failed になる）。
  // 既存の表を作り替えると、いま入っているオファーを失う危険があるので、
  // 足すほうを選んだ。画面と型は案件と共通のまま扱う。
  `CREATE TABLE IF NOT EXISTS ad_introductions (
    id TEXT PRIMARY KEY,
    ad_id TEXT NOT NULL REFERENCES ad_slots(id),
    introducer_id TEXT NOT NULL REFERENCES members(id),
    person_name TEXT NOT NULL,
    person_company TEXT NOT NULL,
    relationship TEXT NOT NULL,
    fit_reason TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'referral',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ad_introduction_messages (
    id TEXT PRIMARY KEY,
    ad_introduction_id TEXT NOT NULL REFERENCES ad_introductions(id),
    sender_id TEXT NOT NULL REFERENCES members(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS introduction_messages (
    id TEXT PRIMARY KEY,
    introduction_id TEXT NOT NULL REFERENCES introductions(id),
    sender_id TEXT NOT NULL REFERENCES members(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  // 会員どうしの**じかのやり取り**。案件にも広告にもぶら下がらない。
  //
  // 「会員を探す」で見つけた相手に、その場で話しかけられるようにするためのもの。
  // 案件を出していない相手には、これまで話しかける道が無かった。
  //
  // **相手ごとに1本**。`pair_key` は2人のIDを並べて小さい順につないだもので、
  // どちらから始めても同じ値になる（`directPairKey`）。始めた人・受けた人の
  // 区別は持たない。持つと「どちらが先か」で行が2本に割れる。
  `CREATE TABLE IF NOT EXISTS direct_messages (
    id TEXT PRIMARY KEY,
    pair_key TEXT NOT NULL,
    sender_id TEXT NOT NULL REFERENCES members(id),
    recipient_id TEXT NOT NULL REFERENCES members(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages(pair_key, created_at)',
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS mobile_auth_codes (
    email TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    requested_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS mobile_sessions (
    token_hash TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  )`,
  // アプリのGoogle/LINEログインが、ブラウザからアプリへ戻す直前のワンタイムコード。
  // 長いセッショントークンはURLに出さず、ここへ暗号化して数分だけ置く。
  `CREATE TABLE IF NOT EXISTS mobile_oauth_handoffs (
    code_hash TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL,
    ciphertext TEXT NOT NULL,
    iv TEXT NOT NULL,
    app_state_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS mobile_push_tokens (
    token TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    platform TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_events (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES members(id),
    meeting_date TEXT NOT NULL,
    meeting_name TEXT NOT NULL,
    venue TEXT NOT NULL,
    ocr_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_people (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES attendance_events(id),
    owner_id TEXT NOT NULL REFERENCES members(id),
    person_name TEXT NOT NULL,
    company TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    is_important INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  // 名刺。drizzle の定義だけが先にあり、起動時には作っていなかった。
  // 管理画面から読むには、ここでも用意する。既にある表は作り直さない。
  `CREATE TABLE IF NOT EXISTS business_cards (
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
  )`,
  // どのやり取りを、どこまで読んだか。**未読の数はここから引き算で出す。**
  // 1通ずつ既読の印を持つと行が増え続けるので、「いつまで読んだか」だけ持つ。
  // 一覧から隠したやり取り。**消すのは自分の一覧からだけ。**
  //
  // 相手のやり取りまで消すと、片方が2人ぶんの記録を捨てられることになる。
  // 仕事の話なので、そこは触らせない（1通ずつの削除とは別の考え方）。
  //
  // **隠したあとに新しく届いたら、また出す。** 隠しっぱなしにすると、
  // 相手からの連絡が黙って呑み込まれる。そのため「いつ隠したか」を持ち、
  // それより新しいやり取りがあれば一覧に戻す。
  `CREATE TABLE IF NOT EXISTS thread_hides (
    member_id TEXT NOT NULL REFERENCES members(id),
    thread_key TEXT NOT NULL,
    hidden_at TEXT NOT NULL,
    PRIMARY KEY (member_id, thread_key)
  )`,
  `CREATE TABLE IF NOT EXISTS thread_reads (
    member_id TEXT NOT NULL REFERENCES members(id),
    -- 'request:<案件ID>:<相手の会員ID>' / 'intro:<オファーID>' / 'ad:<広告オファーID>'
    thread_key TEXT NOT NULL,
    last_read_at TEXT NOT NULL,
    PRIMARY KEY (member_id, thread_key)
  )`,
  // 会員が**その日に開いたか**だけを残す表。
  //
  // Webはクッキーで入るので、これまで「いつ使ったか」がどこにも残っていなかった
  // （mobile_sessions はアプリ専用で、アプリはまだ出していない）。運営が
  // 「この人は続けて使っているか」を見るために、**1人1日1行**だけ置く。
  //
  // **時刻は持たない。** 何時に何をしたかまで残すと、ただの行動ログになる。
  // 知りたいのは「続いているかどうか」なので、日付だけで足りる。
  // 日付は日本時間の YYYY-MM-DD。
  `CREATE TABLE IF NOT EXISTS member_days (
    member_id TEXT NOT NULL REFERENCES members(id),
    day TEXT NOT NULL,
    PRIMARY KEY (member_id, day)
  )`,
  // --- 広告のガチャ（app/gacha.ts）-------------------------------------------
  // 引いた記録。**主キーで「1人1日1回」を守る。** 画面側の制御だけだと、
  // 通信をやり直すだけで何度でも引けてしまう。
  // 日付は日本時間の YYYY-MM-DD。
  `CREATE TABLE IF NOT EXISTS gacha_days (
    member_id TEXT NOT NULL REFERENCES members(id),
    day TEXT NOT NULL,
    -- どの回か（app/gacha.ts の key）。やり直すときは新しい名前にする。
    campaign_key TEXT NOT NULL,
    -- クリスマスかお正月か。あとから内訳を見るために残す。
    season TEXT NOT NULL DEFAULT '',
    prize_key TEXT NOT NULL,
    days INTEGER NOT NULL DEFAULT 0,
    drawn_at TEXT NOT NULL,
    PRIMARY KEY (member_id, day)
  )`,
  // 1人1回だったころの表。**消さない。** 消すと、この名前で残っている
  // 古い記録が読めなくなる。いまは使っていない。
  `CREATE TABLE IF NOT EXISTS gacha_draws (
    member_id TEXT NOT NULL REFERENCES members(id),
    campaign_key TEXT NOT NULL,
    prize_key TEXT NOT NULL,
    days INTEGER NOT NULL DEFAULT 0,
    drawn_at TEXT NOT NULL,
    PRIMARY KEY (member_id, campaign_key)
  )`,
  // 広告の無料券。当たった日数ぶん、広告の申し込みが無料になる。
  //
  // **足りないぶんは払ってもらう形にしてある**（2日券で7日出すなら5日ぶん払う）。
  // 全部まかなえるときだけ使う形にしていたが、7日ためるまで1枚も使えず、
  // 当たった実感が出ないため。
  //
  // 途中まで値引きにすると「支払いが止まったのに券だけ消える」事故が起きるので、
  // **券は枠と同じように取り置きしてから使う。** 申し込みで held_days に移し、
  // 支払いが済んだら used_ad_id を立て、やめたら days_left に戻す。
  `CREATE TABLE IF NOT EXISTS ad_gifts (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    source TEXT NOT NULL DEFAULT 'gacha',
    days INTEGER NOT NULL DEFAULT 0,
    days_left INTEGER NOT NULL DEFAULT 0,
    expires_on TEXT NOT NULL DEFAULT '',
    used_ad_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_ad_slots_member ON ad_slots(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_ad_gifts_member ON ad_gifts(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_gacha_days_campaign ON gacha_days(campaign_key)',
  'CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_request_reports_status_created_at ON request_reports(status, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_request_reports_request_id ON request_reports(request_id)',
  'CREATE INDEX IF NOT EXISTS idx_member_blocks_blocked ON member_blocks(blocked_id)',
  'CREATE INDEX IF NOT EXISTS idx_member_reports_status_created ON member_reports(status, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status ON account_deletion_requests(status, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_member ON account_deletion_requests(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_matching_surveys_status_created_at ON matching_surveys(status, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_matching_surveys_member_id ON matching_surveys(member_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_survey_introductions_unique ON survey_introductions(survey_id, member_id)',
  'CREATE INDEX IF NOT EXISTS idx_survey_introductions_survey_id ON survey_introductions(survey_id)',
  'CREATE INDEX IF NOT EXISTS idx_requests_status_created_at ON requests(status, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_requests_author_created ON requests(author_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_introductions_author_created ON introductions(introducer_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_ad_introductions_author_created ON ad_introductions(introducer_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_direct_messages_sender_created ON direct_messages(sender_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_introduction_messages_sender_created ON introduction_messages(sender_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_requests_category ON requests(category)',
  'CREATE INDEX IF NOT EXISTS idx_introductions_introducer_id ON introductions(introducer_id)',
  'CREATE INDEX IF NOT EXISTS idx_introductions_request_id ON introductions(request_id)',
  'CREATE INDEX IF NOT EXISTS idx_introduction_messages_introduction_id ON introduction_messages(introduction_id)',
  'CREATE INDEX IF NOT EXISTS idx_push_subscriptions_member_id ON push_subscriptions(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_mobile_sessions_member_id ON mobile_sessions(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_mobile_sessions_expires_at ON mobile_sessions(expires_at)',
  'CREATE INDEX IF NOT EXISTS idx_mobile_push_tokens_member_id ON mobile_push_tokens(member_id)',
  'CREATE INDEX IF NOT EXISTS idx_attendance_events_owner_date ON attendance_events(owner_id, meeting_date)',
  'CREATE INDEX IF NOT EXISTS idx_attendance_people_event_id ON attendance_people(event_id)',
  'CREATE INDEX IF NOT EXISTS idx_attendance_people_owner_important ON attendance_people(owner_id, is_important)',
  'CREATE INDEX IF NOT EXISTS idx_business_cards_owner_date ON business_cards(owner_id, exchange_date)',
  'CREATE INDEX IF NOT EXISTS idx_business_cards_owner_favorite ON business_cards(owner_id, is_favorite)',
  'CREATE INDEX IF NOT EXISTS idx_thread_reads_member ON thread_reads(member_id)',
  // 投稿・広告の下書き。公開前の入力だけを持ち、掲示板や枠の空きには出さない。
  `CREATE TABLE IF NOT EXISTS member_drafts (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id),
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_member_drafts_member_kind ON member_drafts(member_id, kind, updated_at)',
];

let initialized = false;

export async function ensureDatabase() {
  if (initialized) return;
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
  await env.DB.batch(lineStatements.map((sql) => env.DB.prepare(sql)));
  await env.DB.batch(socialStatements.map((sql) => env.DB.prepare(sql)));
  const socialColumns = await env.DB.prepare('PRAGMA table_info(social_posts)').all<{name:string}>();
  if (!socialColumns.results.some(c => c.name === 'follow_notice_claim')) {
    try { await env.DB.batch([env.DB.prepare("ALTER TABLE social_posts ADD COLUMN follow_notice_claim TEXT NOT NULL DEFAULT 'legacy'"),env.DB.prepare("UPDATE social_posts SET follow_notice_claim='' WHERE status='draft'")]); }
    catch (error) { const cols = await env.DB.prepare('PRAGMA table_info(social_posts)').all<{name:string}>(); if (!cols.results.some(c=>c.name==='follow_notice_claim')) throw error; }
  }
  const featureCols = await env.DB.prepare('PRAGMA table_info(social_features)').all<{name:string}>();
  for(const [name,sql] of [['category',"ALTER TABLE social_features ADD COLUMN category TEXT NOT NULL DEFAULT ''"],['body',"ALTER TABLE social_features ADD COLUMN body TEXT NOT NULL DEFAULT ''"],['member_ids',"ALTER TABLE social_features ADD COLUMN member_ids TEXT NOT NULL DEFAULT '[]'"],['published_at',"ALTER TABLE social_features ADD COLUMN published_at TEXT NOT NULL DEFAULT ''"]]){
    if(featureCols.results.some(c=>c.name===name))continue;
    try{await env.DB.prepare(sql).run()}catch(e){const cols=await env.DB.prepare('PRAGMA table_info(social_features)').all<{name:string}>();if(!cols.results.some(c=>c.name===name))throw e;}
  }
  const memberColumns = await env.DB.prepare('PRAGMA table_info(members)').all<{ name: string }>();
  const existingColumns = new Set(memberColumns.results.map((column) => column.name));
  const missingColumns = [
    ['name_kana', "ALTER TABLE members ADD COLUMN name_kana TEXT NOT NULL DEFAULT ''"],
    ['company_kana', "ALTER TABLE members ADD COLUMN company_kana TEXT NOT NULL DEFAULT ''"],
    ['position_title', "ALTER TABLE members ADD COLUMN position_title TEXT NOT NULL DEFAULT ''"],
    ['badge', "ALTER TABLE members ADD COLUMN badge TEXT NOT NULL DEFAULT ''"],
    ['business_area', "ALTER TABLE members ADD COLUMN business_area TEXT NOT NULL DEFAULT ''"],
    ['primary_industry', "ALTER TABLE members ADD COLUMN primary_industry TEXT NOT NULL DEFAULT ''"],
    ['industries_json', "ALTER TABLE members ADD COLUMN industries_json TEXT NOT NULL DEFAULT '[]'"],
    ['notify_industries', "ALTER TABLE members ADD COLUMN notify_industries TEXT NOT NULL DEFAULT '[]'"],
    ['recommendation_keywords', "ALTER TABLE members ADD COLUMN recommendation_keywords TEXT NOT NULL DEFAULT '{}'"],
    ['annual_revenue_band', "ALTER TABLE members ADD COLUMN annual_revenue_band TEXT NOT NULL DEFAULT ''"],
    ['membership_status', "ALTER TABLE members ADD COLUMN membership_status TEXT NOT NULL DEFAULT 'invited'"],
    ['membership_source', "ALTER TABLE members ADD COLUMN membership_source TEXT NOT NULL DEFAULT 'direct_contract'"],
    ['membership_period_end', "ALTER TABLE members ADD COLUMN membership_period_end TEXT NOT NULL DEFAULT ''"],
    ['organization_id', "ALTER TABLE members ADD COLUMN organization_id TEXT NOT NULL DEFAULT ''"],
    ['avatar_key', "ALTER TABLE members ADD COLUMN avatar_key TEXT NOT NULL DEFAULT ''"],
    ['avatar_version', 'ALTER TABLE members ADD COLUMN avatar_version INTEGER NOT NULL DEFAULT 0'],
    ['invite_code', "ALTER TABLE members ADD COLUMN invite_code TEXT NOT NULL DEFAULT ''"],
    ['invited_by', "ALTER TABLE members ADD COLUMN invited_by TEXT NOT NULL DEFAULT ''"],
    ['activated_at', "ALTER TABLE members ADD COLUMN activated_at TEXT NOT NULL DEFAULT ''"],
    ['plan', "ALTER TABLE members ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'"],
    ['plan_period_end', "ALTER TABLE members ADD COLUMN plan_period_end TEXT NOT NULL DEFAULT ''"],
    ['plan_source', "ALTER TABLE members ADD COLUMN plan_source TEXT NOT NULL DEFAULT ''"],
    ['facebook_url', "ALTER TABLE members ADD COLUMN facebook_url TEXT NOT NULL DEFAULT ''"],
    ['stripe_customer_id', "ALTER TABLE members ADD COLUMN stripe_customer_id TEXT NOT NULL DEFAULT ''"],
    ['stripe_subscription_id', "ALTER TABLE members ADD COLUMN stripe_subscription_id TEXT NOT NULL DEFAULT ''"],
    ['plan_interval', "ALTER TABLE members ADD COLUMN plan_interval TEXT NOT NULL DEFAULT 'month'"],
    ['bonus_plan', "ALTER TABLE members ADD COLUMN bonus_plan TEXT NOT NULL DEFAULT 'free'"],
    ['bonus_period_end', "ALTER TABLE members ADD COLUMN bonus_period_end TEXT NOT NULL DEFAULT ''"],
    // メッセージが届いたときにメールで知らせるか。**既定は送る。**
    // 毎日開く習慣がまだ無いうちは、届いたことに気づく道がこれしかない。
    ['mail_on_message', 'ALTER TABLE members ADD COLUMN mail_on_message INTEGER NOT NULL DEFAULT 1'],
    // おすすめに出したい業種の案件が投稿されたときのメール。**既定は送る。**
    // メッセージのメール（mail_on_message）とは別に持つ。片方だけ止めたい人が
    // 必ず出るので、1つのスイッチにまとめない。
    ['follow_notify_requests', 'ALTER TABLE members ADD COLUMN follow_notify_requests INTEGER NOT NULL DEFAULT 1'],
    ['follow_notify_blogs', 'ALTER TABLE members ADD COLUMN follow_notify_blogs INTEGER NOT NULL DEFAULT 1'],
    ['mail_on_request', 'ALTER TABLE members ADD COLUMN mail_on_request INTEGER NOT NULL DEFAULT 1'],
    // 自社のPR。**プロフィールを開いた人が読む欄。** 案件とは別で、
    // 「何をしている会社か」をここに書いてもらう。
    ['company_pr', "ALTER TABLE members ADD COLUMN company_pr TEXT NOT NULL DEFAULT ''"],
    // 人が読める会員番号。名簿・請求・問い合わせで「何番の方」と言うためのもの。
    // **内部のIDは members.id のままで、こちらは呼び名にすぎない。**
    // 0 は「まだ振っていない」。下の一度きりの処理と upsertMember で埋める。
    ['member_no', 'ALTER TABLE members ADD COLUMN member_no INTEGER NOT NULL DEFAULT 0'],
    // 自分の投稿・広告にオファーが届いたときのメール。**既定は送る。**
    // mail_on_message（会話が進んだときのメール）とは別に持つ。こちらは
    // 「新しいオファーが来た」という最初の知らせで、性質が違う。
    ['mail_on_offer', 'ALTER TABLE members ADD COLUMN mail_on_offer INTEGER NOT NULL DEFAULT 1'],
    // 運営からのお知らせ・メルマガ。**既定は受け取る。**
    // メッセージ・案件・オファーのメールとは別に持つ。配信停止リンクはこれだけを切る。
    ['mail_on_newsletter', 'ALTER TABLE members ADD COLUMN mail_on_newsletter INTEGER NOT NULL DEFAULT 1'],
    // その日、いちばん最初のオファーをすでにメールで知らせた日（JST）。
    // 空なら「まだ今日は知らせていない」。1日1件目だけをすぐ知らせ、
    // 2件目以降はその日の夜にまとめて送るための目印（sendOfferNotification）。
    ['offer_notified_day', "ALTER TABLE members ADD COLUMN offer_notified_day TEXT NOT NULL DEFAULT ''"],
    // 利用規約への同意日時。登録時の同意記録として残す。投稿のたびに聞き直さない。
    ['feature_material_consent_version', "ALTER TABLE members ADD COLUMN feature_material_consent_version TEXT NOT NULL DEFAULT ''"],
    ['feature_material_consent_at', "ALTER TABLE members ADD COLUMN feature_material_consent_at TEXT NOT NULL DEFAULT ''"],
    ['terms_agreed_at', "ALTER TABLE members ADD COLUMN terms_agreed_at TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [columnName, sql] of missingColumns) {
    if (existingColumns.has(columnName)) continue;
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      // Worker が同時に立ち上がると、どちらも「列がない」と読んだあとで
      // 同じ ALTER TABLE を実行することがある。片方が先に追加済みなら成功扱いにする。
      const current = await env.DB.prepare('PRAGMA table_info(members)').all<{ name: string }>();
      if (!current.results.some((column) => column.name === columnName)) throw error;
    }
    existingColumns.add(columnName);
  }
  const requestColumns = await env.DB.prepare('PRAGMA table_info(requests)').all<{ name: string }>();
  const requestColumnNames = new Set(requestColumns.results.map((column) => column.name));
  if (!requestColumnNames.has('work_intent')) {
    try {
      await env.DB.prepare("ALTER TABLE requests ADD COLUMN work_intent TEXT NOT NULL DEFAULT 'seek-work'").run();
    } catch (error) {
      const current = await env.DB.prepare('PRAGMA table_info(requests)').all<{ name: string }>();
      if (!current.results.some((column) => column.name === 'work_intent')) throw error;
    }
  }
  if (!requestColumnNames.has('industry_tags')) {
    await env.DB.prepare("ALTER TABLE requests ADD COLUMN industry_tags TEXT NOT NULL DEFAULT '[]'").run();
  }
  if (!requestColumnNames.has('image_version')) {
    await env.DB.prepare('ALTER TABLE requests ADD COLUMN image_version INTEGER NOT NULL DEFAULT 0').run();
  }
  for (const [columnName, sql] of [
    // 注目ピン。この日時までは一覧のいちばん上に出す。
    ['pinned_until', "ALTER TABLE requests ADD COLUMN pinned_until TEXT NOT NULL DEFAULT ''"],
    // 募集の延長は1件につき1回まで。使ったかどうかを持つ。
    ['extended_at', "ALTER TABLE requests ADD COLUMN extended_at TEXT NOT NULL DEFAULT ''"],
    // 写真の枚数。0なら写真なし、1以上ならその枚数だけR2に置いてある。
    ['image_count', 'ALTER TABLE requests ADD COLUMN image_count INTEGER NOT NULL DEFAULT 0'],
    // 動画は1本まで。版番号は写真と同じ考え方（0なら無し）。
    ['video_version', 'ALTER TABLE requests ADD COLUMN video_version INTEGER NOT NULL DEFAULT 0'],
    ['video_type', "ALTER TABLE requests ADD COLUMN video_type TEXT NOT NULL DEFAULT ''"],
    // 業種別プロモーション。この業種の一覧で、この日時まで先頭に出す。
    ['promo_industry', "ALTER TABLE requests ADD COLUMN promo_industry TEXT NOT NULL DEFAULT ''"],
    ['promo_until', "ALTER TABLE requests ADD COLUMN promo_until TEXT NOT NULL DEFAULT ''"],
    // 予算の帯。絞り込みに使う。空は「決めていない古い投稿」で、帯の絞り込みには出ない。
    ['budget_band', "ALTER TABLE requests ADD COLUMN budget_band TEXT NOT NULL DEFAULT ''"],
    // 投稿者が書いた具体キーワード。業種の選択とは別に持ち、検索とおすすめに使う。
    ['keywords', "ALTER TABLE requests ADD COLUMN keywords TEXT NOT NULL DEFAULT '[]'"],
  ] as const) {
    if (!requestColumnNames.has(columnName)) await env.DB.prepare(sql).run();
  }
  const commentColumns = await env.DB.prepare('PRAGMA table_info(request_comments)').all<{ name: string }>();
  const commentColumnNames = new Set(commentColumns.results.map((column) => column.name));
  for (const [columnName, sql] of [
    // だれとのやり取りか。投稿者ではないほうの会員のID。空のままの古い行は、
    // 読むときに「書いた本人との1本」として扱うので、書き換えは要らない。
    ['thread_with', "ALTER TABLE request_comments ADD COLUMN thread_with TEXT NOT NULL DEFAULT ''"],
    // 'public'＝会員みんなに見える／'private'＝投稿者とその人だけ。
    // これまでのコメントは全部みんなに見えていたので、既定は public のまま。
    ['visibility', "ALTER TABLE request_comments ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'"],
  ] as const) {
    if (!commentColumnNames.has(columnName)) await env.DB.prepare(sql).run();
  }
  const introColumns = await env.DB.prepare('PRAGMA table_info(introductions)').all<{ name: string }>();
  const introColumnNames = new Set(introColumns.results.map((column) => column.name));
  // オファーの種類。'referral'＝知り合いを紹介、'self'＝自社で請け負う（受注）。
  // 既にある行は全部「紹介」として扱う（受注は後からできた区別なので）。
  if (!introColumnNames.has('kind')) {
    await env.DB.prepare("ALTER TABLE introductions ADD COLUMN kind TEXT NOT NULL DEFAULT 'referral'").run();
  }
  // このオファーを、メールで知らせ終えたか。すぐの1通か、夜のまとめ（digest）
  // のどちらかで送ったら1にする。**二重に送らないための印**で、既読とは別。
  // 既にある行はすべて1（=知らせ済み扱い）にする。ここを足す前からある古い
  // オファーを、夜のまとめ送信でいっせいに掘り出して送りつけないため。
  if (!introColumnNames.has('notified')) {
    await env.DB.prepare('ALTER TABLE introductions ADD COLUMN notified INTEGER NOT NULL DEFAULT 1').run();
  }
  const adIntroColumns = await env.DB.prepare('PRAGMA table_info(ad_introductions)').all<{ name: string }>();
  if (!adIntroColumns.results.some((column) => column.name === 'notified')) {
    await env.DB.prepare('ALTER TABLE ad_introductions ADD COLUMN notified INTEGER NOT NULL DEFAULT 1').run();
  }
  const adColumns = await env.DB.prepare('PRAGMA table_info(ad_slots)').all<{ name: string }>();
  const adColumnNames = new Set(adColumns.results.map((column) => column.name));
  for (const [columnName, sql] of [
    ['view_count', 'ALTER TABLE ad_slots ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0'],
    ['click_count', 'ALTER TABLE ad_slots ADD COLUMN click_count INTEGER NOT NULL DEFAULT 0'],
    // 掲載は月単位をやめ、開始日と終了日で持つようにした。
    ['start_date', "ALTER TABLE ad_slots ADD COLUMN start_date TEXT NOT NULL DEFAULT ''"],
    ['end_date', "ALTER TABLE ad_slots ADD COLUMN end_date TEXT NOT NULL DEFAULT ''"],
    // 説明文。バナーはタイトルと説明文から組み立てるようにした。
    ['description', "ALTER TABLE ad_slots ADD COLUMN description TEXT NOT NULL DEFAULT ''"],
    // 出す場所。バナーと困りごとの上位で、空きの数え方を分ける。
    // 既存の枠はすべてバナーとして扱う（既定値がそうなる）。
    ['placement', "ALTER TABLE ad_slots ADD COLUMN placement TEXT NOT NULL DEFAULT 'banner'"],
    // 掲示板の上位に出すとき、どの大分類の一覧に出すか。空なら全業種の先頭。
    ['industry', "ALTER TABLE ad_slots ADD COLUMN industry TEXT NOT NULL DEFAULT ''"],
    // 実際に請求した税込額。あとから日数×単価で計算し直すと、ランク割引の
    // かかり方が分からず実際とずれる。押さえた時点の額をそのまま残す。
    ['amount_yen', 'ALTER TABLE ad_slots ADD COLUMN amount_yen INTEGER NOT NULL DEFAULT 0'],
    // 無料券で無料にした日数。請求額（amount_yen）は残りの日数ぶんだけなので、
    // 「何日ぶん配ったか」はここを見ないと分からない。売上には混ぜない。
    ['gift_days', 'ALTER TABLE ad_slots ADD COLUMN gift_days INTEGER NOT NULL DEFAULT 0'],
    // 自分の投稿から消した印。行は残して成果の記録を守り、一覧と表示からだけ外す。
    ['deleted_at', "ALTER TABLE ad_slots ADD COLUMN deleted_at TEXT NOT NULL DEFAULT ''"],
    // 掲載期間の延長。支払いが終わるまで余分な日を押さえ、やめたら戻す。
    ['pending_end_date', "ALTER TABLE ad_slots ADD COLUMN pending_end_date TEXT NOT NULL DEFAULT ''"],
    ['pending_extend_at', "ALTER TABLE ad_slots ADD COLUMN pending_extend_at TEXT NOT NULL DEFAULT ''"],
    ['pending_amount_yen', 'ALTER TABLE ad_slots ADD COLUMN pending_amount_yen INTEGER NOT NULL DEFAULT 0'],
  ] as const) {
    if (!adColumnNames.has(columnName)) await env.DB.prepare(sql).run();
  }
  // 無料券に「取り置き」の列を足す。支払いが終わるまで券を減らしたままにして
  // おき、払い終わったら使用済みに、やめたら戻す（下の holdAdGiftDays 参照）。
  const giftColumns = await env.DB.prepare('PRAGMA table_info(ad_gifts)').all<{ name: string }>();
  const giftColumnNames = new Set(giftColumns.results.map((column) => column.name));
  for (const [columnName, sql] of [
    ['held_ad_id', "ALTER TABLE ad_gifts ADD COLUMN held_ad_id TEXT NOT NULL DEFAULT ''"],
    ['held_days', 'ALTER TABLE ad_gifts ADD COLUMN held_days INTEGER NOT NULL DEFAULT 0'],
  ] as const) {
    if (!giftColumnNames.has(columnName)) await env.DB.prepare(sql).run();
  }
  // 月で持っていた枠を、その月の初日〜末日に移す。1回だけ効く。
  await env.DB.prepare(`UPDATE ad_slots SET start_date = month || '-01',
      end_date = date(month || '-01', '+1 month', '-1 day')
    WHERE start_date = '' AND month <> ''`).run();
  // 索引は列ができたあとに作る。statements に混ぜると、列が無い初回に全部こける。
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_ad_slots_period ON ad_slots(placement, status, start_date, end_date)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_member_days_day ON member_days(day)').run();
  // 写真を1枚だけ持っていた投稿を、枚数1として数え直す。1回だけ効く。
  await env.DB.prepare('UPDATE requests SET image_count = 1 WHERE image_count = 0 AND image_version > 0').run();
  await env.DB.prepare("UPDATE referral_credits SET status = 'waiting', earned_at = '' WHERE status = 'capped'").run();
  // 招待特典は契約プランと別の列に持つようにした。前の置き場から移す。
  await env.DB.prepare(`UPDATE members SET bonus_plan = plan, bonus_period_end = plan_period_end,
      plan = 'free', plan_period_end = '', plan_source = ''
    WHERE plan_source = 'referral'`).run();
  // 登録経路ごとの利用開始判定を維持する。既存の確認待ち会員は一括変更しない。
  await env.DB.prepare("UPDATE members SET plan = 'premium' WHERE plan = 'pro'").run();
  // 広告が無料のあいだは券を使えないので、**キャンペーン中に切れる券を延ばす。**
  // すでに配った券は当たった日から90日で書き込んであり、このままだと
  // 使えるようになる前に切れる。使っていない券だけを、期間のあとへ送る。
  if (freeCampaign.until) {
    await env.DB.prepare(`UPDATE ad_gifts SET expires_on = ?
      WHERE used_ad_id = '' AND days_left > 0 AND expires_on != '' AND expires_on <= ?`)
      .bind(giftExpiryFrom(freeCampaign.until), freeCampaign.until).run();
  }
  // メッセージに画像を付けられるようにする。**3つの表に同じ列を足す。**
  // やり取りの入れ物が3つある（案件のオファー／広告のオファー／じかのやり取り）
  // ので、片方だけ足すと画面によって画像が出たり出なかったりする。
  for (const table of ['introduction_messages', 'ad_introduction_messages', 'direct_messages'] as const) {
    const columns = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    if (!columns.results.some((column) => column.name === 'image_key')) {
      await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN image_key TEXT NOT NULL DEFAULT ''`).run();
    }
  }
  // 既存のLINE登録下書きへ、アプリ復帰用の照合値を後から足す。古い行は空のままWeb登録として扱う。
  const lineSignupColumns = await env.DB.prepare('PRAGMA table_info(line_signup_drafts)').all<{ name: string }>();
  if (!lineSignupColumns.results.some((column) => column.name === 'app_state')) {
    try {
      await env.DB.prepare("ALTER TABLE line_signup_drafts ADD COLUMN app_state TEXT NOT NULL DEFAULT ''").run();
    } catch (error) {
      const current = await env.DB.prepare('PRAGMA table_info(line_signup_drafts)').all<{ name: string }>();
      if (!current.results.some((column) => column.name === 'app_state')) throw error;
    }
  }
  if (!lineSignupColumns.results.some(column => column.name === 'feature_material_consent_version')) {
    try { await env.DB.prepare("ALTER TABLE line_signup_drafts ADD COLUMN feature_material_consent_version TEXT NOT NULL DEFAULT ''").run(); }
    catch (error) {
      const current=await env.DB.prepare('PRAGMA table_info(line_signup_drafts)').all<{name:string}>();
      if (!current.results.some(column=>column.name==='feature_material_consent_version')) throw error;
    }
  }
  // 会員番号は、すでに振った人を動かさず、0の人へ最大値の次を振る。
  // created_at の文字列比較で順位を出すと、ISO形式と datetime('now') が混ざったときに
  // 既存番号とぶつかり、 unique index でログイン全体が止まる。
  await assignMissingMemberNumbers();
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_members_no ON members(member_no) WHERE member_no > 0').run();
  await ensureMailSchema();
  await seedDemoData();
  initialized = true;
}

/** 募集期限。空や不正な値は期限なし。既存の日付はそのまま募集期限として残す。 */
function recruitmentDeadline(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : UNLIMITED_LISTING_DEADLINE;
}

function notifyIndustryMatches(preference: string, fields: readonly string[]) {
  if (isIndustry(preference) && matchesIndustry([...fields], preference)) return true;
  return industryKeywordMatches(fields, preference);
}

export function reviewEmailLoginEnabled() {
  return reviewLoginConfigured();
}

export async function isReviewEmailLogin(rawEmail: string) {
  const email = normalizeAuthEmail(rawEmail);
  return Boolean(email && await configuredReviewCode(email));
}

export async function requestMobileAuthCode(rawEmail: string) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  if (!email) throw new Error('正しいメールアドレスを入力してください。');

  const reviewCode = await configuredReviewCode(email);
  // 審査担当が退会を試したあとも、同じ秘密の経路で入り直せるようにする。
  if (reviewCode) await ensureReviewMemberReady(email);

  const membership = await env.DB.prepare(`SELECT membership_status AS status,
    membership_period_end AS currentPeriodEnd FROM members WHERE email = ?`)
    .bind(email).first<{ status: MembershipStatus; currentPeriodEnd: string }>();
  if (!membership) {
    throw new Error('登録済みの会員メールアドレスを入力してください。');
  }
  if (!canUseMembership(membership.status, membership.currentPeriodEnd)) {
    throw new Error('このメールアドレスには現在利用権限がありません。運営窓口へお問い合わせください。');
  }
  await issueMobileAuthCode(email, reviewCode);
}

/**
 * Webの会員ログイン用。アプリと同じ6桁コードを使うが、未登録かどうかは画面に出さない。
 *
 * 登録の有無で返事を変えると、メールアドレスを入れるだけで会員名簿を探れてしまう。
 * 送れない相手にも同じ成功を返し、確認コードの照合も同じ失敗の仕方にする。
 */
export async function requestWebMemberAuthCode(rawEmail: string) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  if (!email) throw new Error('正しいメールアドレスを入力してください。');

  const reviewCode = await configuredReviewCode(email);
  if (reviewCode) {
    await requestMobileAuthCode(email);
    return;
  }

  const membership = await env.DB.prepare(`SELECT membership_status AS status,
    membership_period_end AS currentPeriodEnd FROM members WHERE email = ?`)
    .bind(email).first<{ status: MembershipStatus; currentPeriodEnd: string }>();
  const eligible = Boolean(membership && canUseMembership(membership.status, membership.currentPeriodEnd));
  if (!eligible) {
    await storeSilentWebAuthChallenge(email);
    return;
  }

  try {
    await requestMobileAuthCode(email);
  } catch (error) {
    // 1分以内の再送は、届いたコードをそのまま使ってもらう。返事を変えると再送制限の有無で会員だと分かってしまう。
    if (error instanceof Error && error.message === '認証コードは1分後に再送できます。') return;
    throw error;
  }
}

async function issueMobileAuthCode(email: string, reviewCode: string) {
  const existing = await env.DB.prepare('SELECT requested_at AS requestedAt, attempts, expires_at AS expiresAt FROM mobile_auth_codes WHERE email = ?')
    .bind(email).first<{ requestedAt: string; attempts: number; expiresAt: string }>();
  // 通常会員の1分制限は、メールの送りすぎを防ぐために残す。
  if (!reviewCode && existing && Date.now() - new Date(existing.requestedAt).getTime() < 60_000) {
    throw new Error('認証コードは1分後に再送できます。');
  }
  // 審査用は再送で試行回数を戻さない。戻すと総当たりが何度でもできてしまう。
  if (reviewCode && existing && existing.attempts >= 5 && new Date(existing.expiresAt).getTime() >= Date.now()) {
    return;
  }

  const code = reviewCode || String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
  const codeHash = await hashMobileSecret(`${email}:${code}`);
  if (reviewCode && existing && new Date(existing.expiresAt).getTime() >= Date.now()) {
    await env.DB.prepare(`UPDATE mobile_auth_codes SET code_hash = ?, expires_at = ?, requested_at = ? WHERE email = ?`)
      .bind(codeHash, expiresAt, now.toISOString(), email).run();
  } else {
    await env.DB.prepare(`INSERT INTO mobile_auth_codes (email, code_hash, expires_at, requested_at, attempts)
      VALUES (?, ?, ?, ?, 0)
      ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        requested_at = excluded.requested_at, attempts = 0`)
      .bind(email, codeHash, expiresAt, now.toISOString()).run();
  }

  if (reviewCode) return;

  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) {
    await env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email).run();
    throw new Error('メール認証の送信設定が未完了です。');
  }
  const delivery = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [email],
      subject: `${serviceName} ログイン認証コード`,
      html: `<div style="font-family:Arial,sans-serif;color:#15213a"><h2>ログイン認証コード</h2><p>次の6桁を入力してください。</p><p style="font-size:34px;font-weight:800;letter-spacing:8px;color:#2563eb">${code}</p><p>有効期限は10分です。心当たりがない場合はこのメールを破棄してください。</p></div>`,
    }),
  });
  if (!delivery.ok) {
    await env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email).run();
    throw new Error('認証メールを送信できませんでした。');
  }
}

/** 未登録・利用停止のアドレスにも、届かない確認コードと同じ形の記録だけ残す。 */
async function storeSilentWebAuthChallenge(email: string) {
  const existing = await env.DB.prepare('SELECT requested_at AS requestedAt FROM mobile_auth_codes WHERE email = ?')
    .bind(email).first<{ requestedAt: string }>();
  if (existing && Date.now() - new Date(existing.requestedAt).getTime() < 60_000) return;

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString();
  const codeHash = await hashMobileSecret(`${email}:${code}`);
  await env.DB.prepare(`INSERT INTO mobile_auth_codes (email, code_hash, expires_at, requested_at, attempts)
    VALUES (?, ?, ?, ?, 0)
    ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
      requested_at = excluded.requested_at, attempts = 0`)
    .bind(email, codeHash, expiresAt, now.toISOString()).run();
}

export async function verifyWebMemberAuthCode(rawEmail: string, rawCode: string) {
  try {
    return await verifyMobileAuthCode(rawEmail, rawCode);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // 未登録・利用停止を、コード違いと区別できる文言では返さない。
    if (message === '登録済みの会員メールアドレスを入力してください。' || message === 'このメールアドレスには現在利用権限がありません。運営窓口へお問い合わせください。') {
      throw new Error('認証コードが違います。');
    }
    throw error;
  }
}

export async function verifyMobileAuthCode(rawEmail: string, rawCode: string) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  const code = rawCode.trim();
  if (!email || !/^\d{6}$/.test(code)) throw new Error('メールアドレスと6桁のコードを確認してください。');
  const row = await env.DB.prepare(`SELECT code_hash AS codeHash, expires_at AS expiresAt, attempts
    FROM mobile_auth_codes WHERE email = ?`).bind(email).first<{ codeHash: string; expiresAt: string; attempts: number }>();
  const reviewCode = await configuredReviewCode(email);
  if (row && reviewCode && row.attempts >= 5 && new Date(row.expiresAt).getTime() >= Date.now()) {
    throw new Error('認証コードの有効期限が切れています。再送してください。');
  }
  if (!row || new Date(row.expiresAt).getTime() < Date.now() || row.attempts >= 5) {
    await env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email).run();
    throw new Error('認証コードの有効期限が切れています。再送してください。');
  }
  const codeHash = await hashMobileSecret(`${email}:${code}`);
  const reviewMatches = reviewCode ? await safeTextEqual(code, reviewCode) : true;
  if (!reviewMatches || !safeHashEqual(codeHash, row.codeHash)) {
    await env.DB.prepare('UPDATE mobile_auth_codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
    throw new Error('認証コードが違います。');
  }

  const member = await env.DB.prepare(`SELECT id, display_name AS displayName,
    membership_status AS membershipStatus, membership_period_end AS membershipPeriodEnd
    FROM members WHERE email = ?`)
    .bind(email).first<{ id: string; displayName: string; membershipStatus: MembershipStatus; membershipPeriodEnd: string }>();
  if (!member) {
    await env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email).run();
    throw new Error('登録済みの会員メールアドレスを入力してください。');
  }
  if (!canUseMembership(member.membershipStatus, member.membershipPeriodEnd)) {
    await env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email).run();
    throw new Error('このメールアドレスには現在利用権限がありません。運営窓口へお問い合わせください。');
  }

  const token = randomMobileToken();
  const tokenHash = await hashMobileSecret(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM mobile_auth_codes WHERE email = ?').bind(email),
    env.DB.prepare('DELETE FROM mobile_sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare(`INSERT INTO mobile_sessions (token_hash, member_id, expires_at, created_at, last_seen_at)
      VALUES (?, ?, ?, ?, ?)`).bind(tokenHash, member.id, expiresAt, now, now),
  ]);
  return { token, expiresAt, user: { userId: member.id, email, displayName: member.displayName, fullName: member.displayName } satisfies SessionUser };
}

export async function startMemberSessionByEmail(rawEmail: string) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  if (!email) throw new Error('メールアドレスを確認できませんでした。');

  const member = await env.DB.prepare(`SELECT id, display_name AS displayName,
    membership_status AS membershipStatus, membership_period_end AS membershipPeriodEnd
    FROM members WHERE email = ?`)
    .bind(email).first<{ id: string; displayName: string; membershipStatus: MembershipStatus; membershipPeriodEnd: string }>();
  if (!member) throw new Error('登録済みの会員メールアドレスでログインしてください。');
  // 運営のアカウントは利用状態で止めない。確認用の口が、設定の行き違いで
  // 閉じてしまうと直せなくなるため（app/admin-emails.ts）。
  if (!isAdminEmail(email) && !canUseMembership(member.membershipStatus, member.membershipPeriodEnd)) {
    throw new Error('このアカウントには現在利用権限がありません。運営窓口へお問い合わせください。');
  }

  const token = randomMobileToken();
  const tokenHash = await hashMobileSecret(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM mobile_sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare(`INSERT INTO mobile_sessions (token_hash, member_id, expires_at, created_at, last_seen_at)
      VALUES (?, ?, ?, ?, ?)`).bind(tokenHash, member.id, expiresAt, now, now),
  ]);
  return { token, expiresAt, user: { userId: member.id, email, displayName: member.displayName, fullName: member.displayName } satisfies SessionUser };
}

/**
 * 手元で動かすときのログイン。**呼び出し側（/api/dev/signin）が
 * import.meta.env.DEV で閉じているので、本番のビルドには入らない。**
 *
 * もとはChatGPT Sitesのプラグインが `seedy@sites.test` として入れてくれていた。
 * Sitesから切り離したので、同じ会員を自前で用意する。IDを変えると手元のD1に
 * 溜めた投稿や紹介の実績が迷子になるため、`local_seedy` のまま引き継ぐ。
 */
export async function startLocalDevSession(asMemberId = '') {
  await ensureDatabase();
  const now = new Date().toISOString();
  // 手元で「別の会員として」動きを見たいときのため。紹介のやり取りのように
  // 2人いないと確かめられない画面があるので、既にいる会員に成り代われる。
  // **開発サーバー専用**（呼び出し側が import.meta.env.DEV とlocalhostで閉じている）。
  if (asMemberId) {
    const other = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind(asMemberId).first<{ id: string }>();
    if (!other) throw new Error('その会員はいません。');
    return startSessionFor(other.id, now);
  }
  const id = 'local_seedy';
  const email = 'seedy@sites.test';
  await env.DB.prepare(`INSERT INTO members (id, email, display_name, venue, membership_status, activated_at, created_at)
    VALUES (?, ?, ?, '', 'active', ?, ?)
    ON CONFLICT(id) DO UPDATE SET membership_status = 'active'`).bind(id, email, 'Seedy', now, now).run();

  return startSessionFor(id, now);
}

async function startSessionFor(memberId: string, now: string) {
  const token = randomMobileToken();
  const tokenHash = await hashMobileSecret(token);
  const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM mobile_sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare(`INSERT INTO mobile_sessions (token_hash, member_id, expires_at, created_at, last_seen_at)
      VALUES (?, ?, ?, ?, ?)`).bind(tokenHash, memberId, expiresAt, now, now),
  ]);
  return { token, expiresAt };
}

export async function getMobileSessionAccess(token: string, options: { skipLineAuthorization?: boolean; readOnly?: boolean } = {}): Promise<{ user: SessionUser; membership: MembershipAccess } | null> {
  if (!options.readOnly) await ensureDatabase();
  if (token.length < 32 || token.length > 256) return null;
  const tokenHash = await hashMobileSecret(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(`SELECT m.id AS userId, m.email, m.display_name AS displayName,
    m.membership_status AS membershipStatus, m.membership_source AS membershipSource,
    m.membership_period_end AS membershipPeriodEnd, m.organization_id AS organizationId,
    s.expires_at AS expiresAt FROM mobile_sessions s JOIN members m ON m.id = s.member_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).bind(tokenHash, now)
    .first<{ userId: string; email: string; displayName: string; membershipStatus: MembershipStatus; membershipSource: string; membershipPeriodEnd: string; organizationId: string; expiresAt: string }>();
  if (!row) return null;
  const lineSession = await env.DB.prepare('SELECT member_id AS memberId FROM line_sessions WHERE token_hash=?').bind(tokenHash).first<{ memberId: string }>();
  if (lineSession) {
    if (lineSession.memberId !== row.userId) return null;
    // skipは本人確認メールを送る前のcookie識別専用。通常の画面/API認可には使わない。
    // Google・メールで発行した独立sessionにはLINEの障害や取消を波及させない。
    if (!options.skipLineAuthorization) {
      try {
        const { checkLineAuthorization } = await import('./line-authorization');
        if (await checkLineAuthorization(row.userId, { readOnly: options.readOnly }) !== 'valid') return null;
      } catch { return null; }
    }
  }
  // 外部確認の途中でログアウト/解除されたsessionを、古いSELECT結果から復活させない。
  const currentTime = new Date().toISOString();
  const touched = options.readOnly
    ? await env.DB.prepare('SELECT 1 FROM mobile_sessions WHERE token_hash=? AND member_id=? AND expires_at>?')
      .bind(tokenHash, row.userId, currentTime).first()
    : await env.DB.prepare('UPDATE mobile_sessions SET last_seen_at=? WHERE token_hash=? AND member_id=? AND expires_at>? RETURNING token_hash')
      .bind(currentTime, tokenHash, row.userId, currentTime).first();
  if (!touched) return null;
  const status = normalizeMembershipStatus(row.membershipStatus);
  return {
    user: { userId: row.userId, email: row.email, displayName: row.displayName, fullName: row.displayName },
    membership: {
      status,
      source: row.membershipSource === 'organization_contract' ? 'organization_contract' : 'direct_contract',
      currentPeriodEnd: row.membershipPeriodEnd,
      organizationId: row.organizationId,
      canUseApp: isAdminEmail(row.email) || canUseMembership(status, row.membershipPeriodEnd),
    },
  };
}


export async function revokeMobileSession(token: string) {
  await ensureDatabase();
  if (token.length < 32 || token.length > 256) return;
  await env.DB.prepare('DELETE FROM mobile_sessions WHERE token_hash = ?').bind(await hashMobileSecret(token)).run();
}

const MOBILE_OAUTH_HANDOFF_MS = 5 * 60_000;

async function purgeExpiredMobileOAuthHandoffs() {
  const now = Date.now();
  // 引き換えられなかったセッションは、暗号文が残っているあいだに無効にする。
  await env.DB.batch([
    env.DB.prepare('DELETE FROM line_sessions WHERE token_hash IN (SELECT token_hash FROM mobile_oauth_handoffs WHERE expires_at <= ?)').bind(now),
    env.DB.prepare('DELETE FROM mobile_sessions WHERE token_hash IN (SELECT token_hash FROM mobile_oauth_handoffs WHERE expires_at <= ?)').bind(now),
    env.DB.prepare('DELETE FROM mobile_oauth_handoffs WHERE expires_at <= ?').bind(now),
  ]);
}

/** アプリがシステムブラウザから戻った直後にだけ使えるワンタイムコードを発行する。 */
export async function createMobileOAuthHandoff(token: string, expiresAt: string, appState: string) {
  if (token.length < 32 || token.length > 256 || !isMobileAppState(appState) || Number.isNaN(new Date(expiresAt).getTime())) {
    throw new Error('ログインを完了できませんでした。');
  }
  await ensureDatabase();
  await purgeExpiredMobileOAuthHandoffs();
  const code = randomMobileToken();
  const sealed = await sealMobileOAuthPayload(JSON.stringify({ token, expiresAt }));
  const tokenHash = await hashMobileSecret(token);
  await env.DB.prepare(`INSERT INTO mobile_oauth_handoffs (code_hash, token_hash, ciphertext, iv, app_state_hash, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(
    await hashMobileSecret(`mobile-oauth-code:${code}`),
    tokenHash,
    sealed.ciphertext,
    sealed.iv,
    await hashMobileSecret(`mobile-oauth-state:${appState}`),
    Date.now() + MOBILE_OAUTH_HANDOFF_MS,
  ).run();
  return code;
}

/** コードとアプリ側の照合値が両方そろったときだけ、一度きりトークンを返す。 */
export async function consumeMobileOAuthHandoff(rawCode: string, rawState: string) {
  if (!isMobileAppState(rawCode) || !isMobileAppState(rawState)) throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  await ensureDatabase();
  await purgeExpiredMobileOAuthHandoffs();
  const row = await env.DB.prepare(`DELETE FROM mobile_oauth_handoffs
    WHERE code_hash = ? AND app_state_hash = ? AND expires_at > ?
    RETURNING ciphertext, iv`).bind(
    await hashMobileSecret(`mobile-oauth-code:${rawCode}`),
    await hashMobileSecret(`mobile-oauth-state:${rawState}`),
    Date.now(),
  ).first<{ ciphertext: string; iv: string }>();
  if (!row) throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  let payload: { token?: unknown; expiresAt?: unknown };
  try {
    payload = JSON.parse(await openMobileOAuthPayload(row.ciphertext, row.iv)) as { token?: unknown; expiresAt?: unknown };
  } catch {
    throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  }
  if (typeof payload.token !== 'string' || payload.token.length < 32 || payload.token.length > 256 || typeof payload.expiresAt !== 'string' || new Date(payload.expiresAt).getTime() <= Date.now()) {
    throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  }
  const access = await getMobileSessionAccess(payload.token);
  if (!access) {
    await revokeMobileSession(payload.token);
    throw new Error('ログインの確認に失敗しました。もう一度お試しください。');
  }
  return { token: payload.token, expiresAt: payload.expiresAt, user: access.user };
}

export async function getMembershipAccess(userId: string): Promise<MembershipAccess> {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT membership_status AS status, membership_source AS source,
    membership_period_end AS currentPeriodEnd, organization_id AS organizationId, email
    FROM members WHERE id = ?`).bind(userId).first<Omit<MembershipAccess, 'canUseApp'> & { email: string }>();
  const status = normalizeMembershipStatus(row?.status);
  const currentPeriodEnd = row?.currentPeriodEnd ?? '';
  return {
    status,
    source: row?.source === 'organization_contract' ? 'organization_contract' : 'direct_contract',
    currentPeriodEnd,
    organizationId: row?.organizationId ?? '',
    canUseApp: isAdminEmail(row?.email ?? '') || canUseMembership(status, currentPeriodEnd),
  };
}

export async function saveMobilePushToken(user: SessionUser, token: string, platform: string) {
  await upsertMember(user);
  if (!/^ExponentPushToken\[[A-Za-z0-9_-]+\]$/.test(token) && !/^ExpoPushToken\[[A-Za-z0-9_-]+\]$/.test(token)) {
    throw new Error('通知端末を登録できませんでした。');
  }
  const safePlatform = platform === 'ios' || platform === 'android' ? platform : 'unknown';
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO mobile_push_tokens (token, member_id, platform, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET member_id = excluded.member_id, platform = excluded.platform,
      updated_at = excluded.updated_at`)
    .bind(token, user.userId, safePlatform, now, now).run();
}

export async function deleteMobilePushToken(user: SessionUser, token: string) {
  await ensureDatabase();
  await env.DB.prepare('DELETE FROM mobile_push_tokens WHERE token = ? AND member_id = ?')
    .bind(token, user.userId).run();
}

export async function deleteMobileAccount(user: SessionUser) {
  await ensureDatabase();
  const member = await env.DB.prepare('SELECT avatar_key AS avatarKey, email FROM members WHERE id = ?')
    .bind(user.userId).first<{ avatarKey: string; email: string }>();
  if (!member) return;
  // 退会で紐付けを黙って消さず、本人の解除操作でLINE公式deauthorizeとローカル解除を先に終える。
  const lineLinkQuery = 'SELECT 1 FROM line_accounts WHERE member_id = ?1';
  const lineLinkedMessage = '先にLINE連携を解除してください。LINE側の解除が確認できるまで、自動退会は完了していません。';
  if (await env.DB.prepare(lineLinkQuery).bind(user.userId).first()) throw new Error(lineLinkedMessage);

  // 相手の商談・紹介特典・課金記録まで消す方針は未決定。匿名の会員を勝手に
  // 残すこともしない。対象がある場合は何も消さず、運営での確認へ戻す。
  // 同じ条件を各DELETEにも付け、事前確認とbatchの間に届いた記録を守る。
  // ここで検出する共有レコードは、このbatchでは一切削除しない。
  const protectedQueries = [
    // 事前確認の後に再連携された場合も、各DELETEの条件で一切削除せず止める。
    lineLinkQuery,
    `SELECT 1 FROM members WHERE id = ?1 AND (stripe_customer_id <> '' OR stripe_subscription_id <> '' OR plan_source = 'stripe' OR (plan <> 'free' AND plan_source <> 'referral'))`,
    'SELECT 1 FROM members WHERE invited_by = ?1 AND id <> ?1',
    'SELECT 1 FROM referral_credits WHERE inviter_id = ?1 OR invitee_id = ?1',
    'SELECT 1 FROM direct_messages WHERE sender_id = ?1 OR recipient_id = ?1',
    'SELECT 1 FROM introductions WHERE introducer_id = ?1 OR request_id IN (SELECT id FROM requests WHERE author_id = ?1)',
    'SELECT 1 FROM introduction_messages WHERE sender_id = ?1',
    'SELECT 1 FROM ad_slots WHERE member_id = ?1',
    'SELECT 1 FROM ad_introductions WHERE introducer_id = ?1',
    'SELECT 1 FROM ad_introduction_messages WHERE sender_id = ?1',
    "SELECT 1 FROM ad_gifts WHERE member_id = ?1 AND (used_ad_id <> '' OR held_ad_id <> '' OR held_days <> 0)",
    'SELECT 1 FROM request_comments WHERE member_id <> ?1 AND (request_id IN (SELECT id FROM requests WHERE author_id = ?1) OR thread_with = ?1)',
    'SELECT 1 FROM request_reports WHERE reporter_id <> ?1 AND request_id IN (SELECT id FROM requests WHERE author_id = ?1)',
    'SELECT 1 FROM survey_introductions WHERE member_id = ?1 OR survey_id IN (SELECT id FROM matching_surveys WHERE member_id = ?1)',
    'SELECT 1 FROM attendance_people WHERE owner_id <> ?1 AND event_id IN (SELECT id FROM attendance_events WHERE owner_id = ?1)',
  ];
  // 例会は別の初期化経路で作られ、外部キーを持たない。名簿・回答・AI結果の
  // 保持方針を決めずに紐付けだけ消すと、個人情報を取り残すため止める。
  const meetingTable = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meeting_member_links'").first();
  if (meetingTable) protectedQueries.push('SELECT 1 FROM meeting_member_links WHERE member_id = ?1');
  const allowed = protectedQueries.map((sql) => `NOT EXISTS (${sql})`).join(' AND ');
  const eligible = await env.DB.prepare(`SELECT 1 FROM members WHERE id = ?1 AND ${allowed}`).bind(user.userId).first();
  const blockedMessage = '共有のやり取り・紹介特典・広告・課金・例会の記録があるため、自動退会は完了していません。データは削除していません。運営に退会手続きをお問い合わせください。';
  if (!eligible) throw new Error(blockedMessage);

  const requestIds = await env.DB.prepare('SELECT id, image_count AS imageCount, image_version AS imageVersion, video_version AS videoVersion FROM requests WHERE author_id = ?')
    .bind(user.userId).all<{ id: string; imageCount: number; imageVersion: number; videoVersion: number }>();
  const requestKeys = (await Promise.all(requestIds.results.map(requestMediaObjectKeys))).flat();
  const designKeys=await profileDesignKeys(user.userId);
  const socialImages = await env.DB.prepare("SELECT id FROM social_images WHERE owner_id = ?").bind(user.userId).all<{id: string}>();
  const deletes = [
    'DELETE FROM push_subscriptions WHERE member_id = ?1',
    'DELETE FROM mobile_push_tokens WHERE member_id = ?1',
    'DELETE FROM line_notification_outbox WHERE member_id = ?1',
    // 専用LINE登録draftは本人が確認したメールに結び付く。先に対応OAuthを失効させる。
    'DELETE FROM line_oauth_flows WHERE draft_id IN (SELECT id FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1))',
    'DELETE FROM line_signup_handoffs WHERE draft_id IN (SELECT id FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1))',
    'DELETE FROM line_signup_drafts WHERE email = (SELECT email FROM members WHERE id = ?1)',
    // member_idが空のフローでも、本人のセッションに結び付いたものは失効する。
    'DELETE FROM line_oauth_flows WHERE (member_id = ?1 OR session_hash IN (SELECT token_hash FROM mobile_sessions WHERE member_id = ?1) OR session_hash IN (SELECT token_hash FROM line_sessions WHERE member_id = ?1))',
    'DELETE FROM line_privacy_codes WHERE member_id = ?1',
    'DELETE FROM line_data_origins WHERE member_id = ?1',
    'DELETE FROM line_sessions WHERE member_id = ?1',
    'DELETE FROM mobile_sessions WHERE member_id = ?1',
    'DELETE FROM member_product_events WHERE member_id = ?1',
    'DELETE FROM thread_reads WHERE member_id = ?1',
    'DELETE FROM thread_hides WHERE member_id = ?1',
    'DELETE FROM member_days WHERE member_id = ?1',
    'DELETE FROM gacha_days WHERE member_id = ?1',
    'DELETE FROM gacha_draws WHERE member_id = ?1',
    'DELETE FROM ad_gifts WHERE member_id = ?1',
    'DELETE FROM attendance_people WHERE owner_id = ?1',
    'DELETE FROM attendance_events WHERE owner_id = ?1',
    'DELETE FROM request_reports WHERE reporter_id = ?1',
    'DELETE FROM member_blocks WHERE blocker_id = ?1 OR blocked_id = ?1',
    'DELETE FROM member_reports WHERE reporter_id = ?1 OR target_member_id = ?1',
    'DELETE FROM matching_surveys WHERE member_id = ?1',
    'DELETE FROM request_comments WHERE member_id = ?1',
    ...(await mediaRefsInstalled() ? [
    "DELETE FROM admin_media_refs WHERE slot_group IN ('request-photos','request-video') AND record_id IN (SELECT id FROM requests WHERE author_id = ?1)",
    ] : []),
    'DELETE FROM requests WHERE author_id = ?1',
    'DELETE FROM member_drafts WHERE member_id = ?1',
    'DELETE FROM feedback WHERE member_id = ?1',
    'DELETE FROM mail_campaign_recipients WHERE member_id = ?1',
    'DELETE FROM mobile_auth_codes WHERE email = (SELECT email FROM members WHERE id = ?1)',
    'DELETE FROM members WHERE id = ?1',
  ];
  // 登録用メールコードも失効する（通常ログイン用とは別表）。確実にこの
  // メールだけに結び付くdraftとOAuthフローに限り、一緒に取り除く。
  const registrationColumns = await env.DB.prepare('PRAGMA table_info(meeting_registration_codes)').all<{ name: string }>();
  if (registrationColumns.results.length) {
    const registrationDeletes: string[] = [];
    if (registrationColumns.results.some((column) => column.name === 'draft_id')) {
      const ownedDrafts = `SELECT c.draft_id FROM meeting_registration_codes c
        WHERE c.email = (SELECT email FROM members WHERE id = ?1) AND c.draft_id <> ''
        AND NOT EXISTS (SELECT 1 FROM meeting_registration_codes other WHERE other.draft_id = c.draft_id AND other.email <> c.email)`;
      registrationDeletes.push(`DELETE FROM line_oauth_flows WHERE draft_id IN (${ownedDrafts})`);
      const draftTable = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meeting_signup_drafts'").first();
      if (draftTable) registrationDeletes.push(`DELETE FROM meeting_signup_drafts WHERE id IN (${ownedDrafts})`);
    }
    registrationDeletes.push('DELETE FROM meeting_registration_codes WHERE email = (SELECT email FROM members WHERE id = ?1)');
    deletes.splice(deletes.length - 1, 0, ...registrationDeletes);
  }
  // D1のbatchは原子的。未把握の外部キーが増えても、一部だけ消さず全体を戻す。
  const results = await env.DB.batch(deletes.map((sql) => env.DB.prepare(`${sql} AND ${allowed}`).bind(user.userId)));
  if (!results.at(-1)?.meta.changes) throw new Error(blockedMessage);

  // 2枚目以降の写真と動画も対象。DBの削除が成立するまではR2に触らない。
  const objectKeys = [member.avatarKey, ...requestKeys, ...designKeys, ...socialImages.results.map(image => `social-images/${image.id}`)].filter(Boolean);
  const imageResults = await Promise.allSettled(objectKeys.map((key) => env.AVATARS.delete(key)));
  if (imageResults.some((result) => result.status === 'rejected')) {
    // R2とD1は同じトランザクションにできない。完全消去と偽って成功を返さない。
    throw new Error('アカウントとLINE連携は削除しましたが、一部の画像の削除に失敗しました。運営に画像の削除確認をお問い合わせください。');
  }
}

function normalizeAuthEmail(value: string) {
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : '';
}

async function configuredReviewCode(email: string) {
  if (!isReviewLoginEmail(email)) return '';
  const reviewEmail = normalizeAuthEmail(String(env.REVIEW_AUTH_EMAIL || ''));
  const reviewCode = String(env.REVIEW_AUTH_CODE || '').trim();
  if (!reviewEmail || !/^\d{6}$/.test(reviewCode)) return '';
  return (await safeTextEqual(email, reviewEmail)) ? reviewCode : '';
}

async function digestText(value: string) {
  const bytes = new TextEncoder().encode(value);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function safeTextEqual(left: string, right: string) {
  return safeHashEqual(await digestText(left), await digestText(right));
}

async function ensureReviewMemberReady(email: string) {
  const now = new Date().toISOString();
  const existing = await env.DB.prepare(`SELECT id, display_name AS displayName, membership_status AS status,
    membership_period_end AS periodEnd FROM members WHERE email = ?`)
    .bind(email).first<{ id: string; displayName: string; status: MembershipStatus; periodEnd: string }>();
  if (!existing) {
    const taken = await env.DB.prepare('SELECT id FROM members WHERE id = ?').bind('store-review').first();
    const id = taken ? `store-review-${crypto.randomUUID()}` : 'store-review';
    await env.DB.prepare(`INSERT INTO members (id, email, display_name, venue, membership_status, membership_source,
      activated_at, invite_code, invited_by, created_at)
      VALUES (?, ?, '審査用アカウント', '', 'active', 'direct_contract', ?, '', '', ?)`)
      .bind(id, email, now, now).run();
    await assignMemberNumber(id);
    return;
  }
  if (!canUseMembership(existing.status, existing.periodEnd) || !existing.displayName || existing.displayName === '退会した会員') {
    await env.DB.prepare(`UPDATE members SET membership_status = 'active',
      display_name = CASE WHEN display_name = '' OR display_name = '退会した会員' THEN '審査用アカウント' ELSE display_name END,
      activated_at = CASE WHEN activated_at = '' THEN ? ELSE activated_at END
      WHERE id = ?`).bind(now, existing.id).run();
  }
  await assignMemberNumber(existing.id);
  const deletionTable = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'account_deletion_requests'").first();
  if (deletionTable) {
    await env.DB.prepare(`UPDATE account_deletion_requests SET status = 'canceled', updated_at = ?
      WHERE member_id = ? AND status = 'pending'`).bind(now, existing.id).run();
  }
}

function normalizeMembershipStatus(value: unknown): MembershipStatus {
  return value === 'active' || value === 'past_due' || value === 'canceled' ? value : 'invited';
}

function canUseMembership(status: unknown, currentPeriodEnd: string) {
  const normalized = normalizeMembershipStatus(status);
  if (normalized === 'invited' || normalized === 'canceled') return false;
  if (normalized === 'past_due') return Boolean(currentPeriodEnd) && new Date(currentPeriodEnd).getTime() > Date.now();
  return true;
}

export async function hashMobileSecret(value: string) {
  // 手元は .dev.vars が無くても動いてほしい。import.meta.env.DEV は本番ビルドで
  // false に置き換わるため、この既定値が本番に紛れ込むことはない。
  const pepper = env.AUTH_CODE_PEPPER || (import.meta.env.DEV ? 'local-development-pepper' : '');
  if (!pepper) throw new Error('認証用の秘密鍵が未設定です。');
  const bytes = new TextEncoder().encode(`${value}:${pepper}`);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function safeHashEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function randomMobileToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * 手元で動かすときのサンプル。**本番には入れない。**
 *
 * import.meta.env.DEV は本番ビルドで false になるので、この関数の中身ごと消える。
 * もとは本番でも入れていて、投稿が0件になると入り直す作りだった。会員が
 * サンプルを消しても、次に誰かが開いた瞬間また生えてくることになる。
 */
async function seedDemoData() {
  if (!import.meta.env.DEV) return;
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM requests').first<{ count: number }>();
  if (Number(row?.count ?? 0) > 0) return;

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO members (id, email, display_name, venue, company, intro_count, deal_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('sample-tanaka', 'tanaka@example.jp', '田中 美咲', '', '株式会社ミナト｜採用支援', 11, 4, now),
    env.DB.prepare('INSERT OR IGNORE INTO members (id, email, display_name, venue, company, intro_count, deal_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('sample-sato', 'sato@example.jp', '佐藤 健一', '', 'SATO HAIR｜美容室経営', 6, 2, now),
  ]);

  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO requests (id, author_id, category, title, description, budget_label, area, deadline, status, industry_tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind('sample-video-partner', 'sample-tanaka', 'collaboration', '店舗の採用課題を一緒に解決できる、動画制作会社を探しています', '飲食店向けの採用支援をしています。採用SNSの企画から撮影・編集まで、長く組める制作パートナーと出会いたいです。', '月額 20〜40万円', '東京都', '2026-09-30', 'open', '["映像・写真","Web・広告"]', '2026-08-27T09:00:00.000Z'),
    env.DB.prepare('INSERT OR IGNORE INTO requests (id, author_id, category, title, description, budget_label, area, deadline, status, industry_tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind('sample-salon-designer', 'sample-sato', 'project', '10月オープン予定の美容室に強い、内装デザイナーを探しています', '恵比寿の18坪の物件です。動線設計と照明にこだわりたいので、美容室の実績がある方をご紹介ください。', '300〜450万円', '東京都', '2026-09-10', 'open', '["美容・健康","建設・不動産"]', '2026-08-26T10:30:00.000Z'),
  ]);
}

/**
 * 会員の行があることを確かめ、名前とメールを最新にする。
 *
 * 既にセッションを持つ会員だけを更新する。退会と競合した古いリクエストから
 * 会員が復活しないよう、新規行は作らない。登録は同意付きの専用経路で行う。
 */
export async function upsertMember(user: SessionUser) {
  await ensureDatabase();
  // 認証後に別リクエストが退会を完了していたら、古いSessionUserから
  // 会員を復活させない。新規作成は同意を確認する登録経路だけに限る。
  const updated = await env.DB.prepare('UPDATE members SET email = ?, display_name = ? WHERE id = ?')
    .bind(user.email, user.displayName, user.userId).run();
  if (!updated.meta.changes) throw new Error('このアカウントは退会済みか存在しません。ログインし直してください。');
  // 会員番号を振る。**まだ0の人だけ**なので、何度呼んでも番号は変わらない。
  await assignMemberNumber(user.userId);
}

/** 0の会員へ、いまの最大値の次を振る。既存番号は変えない。 */
export async function assignMissingMemberNumbers() {
  const missing = await env.DB.prepare('SELECT id FROM members WHERE member_no = 0 ORDER BY id').all<{ id: string }>();
  for (const row of missing.results) await assignMemberNumber(row.id);
}

async function assignMemberNumber(memberId: string) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await env.DB.prepare(`UPDATE members SET member_no = (SELECT COALESCE(MAX(member_no), 0) + 1 FROM members)
        WHERE id = ? AND member_no = 0`).bind(memberId).run();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/UNIQUE|idx_members_no/i.test(message) || attempt === 4) throw error;
    }
  }
}

/**
 * サンプルの投稿を本番の一覧から外す条件。
 *
 * サンプルの会員はメールが `@example.jp`（RFC2606の予約ドメインなので、
 * 本物の会員とぶつからない）。行そのものを消すのは1回きりの作業なので
 * `docs/sample-cleanup-ja.md` の手順に譲り、**ここでは見せないだけ**にする。
 * 消す処理を起動経路に置いて全画面を落としたことがあるため、二度とやらない。
 *
 * 手元の開発サーバーでは外さない。中身が無いと画面の確認ができない。
 * `import.meta.env.DEV` は本番ビルドで false の定数に置き換わる。
 */
const hideSamples = import.meta.env.DEV ? ''
  : "WHERE m.email NOT LIKE '%@example.jp' AND m.email NOT LIKE '%@example.com'";

/**
 * その人が**今日このサービスを開いた**ことを残す。1人1日1行だけ。
 *
 * 主キーが (member_id, day) なので、同じ日に何度呼んでも増えない。
 * 掲示板を読みに来たところ（getBoardData）から呼んでいるので、
 * 開けば必ず残り、開かなければ残らない。
 *
 * **失敗しても黙って流す。** 出席の記録のために掲示板が出ないのは本末転倒。
 */
export async function touchMemberDay(memberId: string) {
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO member_days (member_id, day) VALUES (?, ?)')
      .bind(memberId, jstDate()).run();
  } catch (error) {
    console.error('touchMemberDay failed', error);
  }
}

export async function getBoardData(user: SessionUser) {
  await upsertMember(user);
  await touchMemberDay(user.userId);
  const requestsResult = await env.DB.prepare(`SELECT r.id, r.category, r.work_intent AS workIntent, r.title, r.description,
    r.budget_label AS budgetLabel, r.budget_band AS budgetBand, r.area, r.industry_tags AS industryTagsJson,
    r.keywords AS keywordsJson,
    r.deadline, r.status, r.image_version AS imageVersion, r.created_at AS createdAt,
    r.pinned_until AS pinnedUntil, r.extended_at AS extendedAt,
    r.image_count AS imageCount, r.video_version AS videoVersion,
    r.promo_industry AS promoIndustry, r.promo_until AS promoUntil,
    m.display_name AS authorName, m.company AS authorCompany, m.venue AS authorVenue,
    m.position_title AS authorPositionTitle,
    m.business_area AS authorBusinessArea,
    m.annual_revenue_band AS authorRevenueBand,
    m.id AS authorId, m.avatar_key AS authorAvatarKey, m.avatar_version AS authorAvatarVersion,
    m.facebook_url AS authorFacebookUrl,
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id) AS introCount,
    -- 自分が出したオファーの数。オファーは本人と投稿者にしか見えないので、
    -- やり取り欄では「出した／届いている」という事実だけを出す。
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id AND i.introducer_id = ?) AS myIntroCount,
    -- **動きが見えるように、内訳も出す。** 中身は本人と投稿者だけのものなので
    -- 出さないが、「何件届いているか」は会員みんなに見せてよい。むしろ見せないと、
    -- 誰も動いていない掲示板に見えてしまう。
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id AND i.kind = 'self') AS offerCount,
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id AND i.kind != 'self') AS referralCount
    FROM requests r
    JOIN members m ON m.id = r.author_id
    ${hideSamples}
    ORDER BY CASE WHEN r.pinned_until > ? THEN 0 ELSE 1 END, r.created_at DESC`)
    .bind(user.userId, new Date().toISOString())
    .all<Omit<BoardRequest, 'industryTags' | 'keywords' | 'thumbUrl' | 'imageUrl' | 'imageUrls' | 'mine'> & { industryTagsJson: string; keywordsJson: string; imageVersion: number; imageCount: number; videoVersion: number; authorId: string; authorAvatarKey: string; authorAvatarVersion: number }>();

  const member = await env.DB.prepare(`SELECT member_no AS memberNo, display_name AS displayName, name_kana AS nameKana,
    venue, company, company_kana AS companyKana,
    position_title AS positionTitle, business_area AS businessArea,
    primary_industry AS primaryIndustry, industries_json AS industriesJson, notify_industries AS notifyIndustriesJson,
    annual_revenue_band AS annualRevenueBand, facebook_url AS facebookUrl, company_pr AS companyPr,
    avatar_key AS avatarKey, avatar_version AS avatarVersion,
    terms_agreed_at AS termsAgreedAt,
    intro_count AS introCount, deal_count AS dealCount,
    (SELECT COUNT(*) FROM introductions i JOIN requests r ON r.id = i.request_id
      WHERE r.author_id = members.id) AS receivedIntroCount,
    -- **会員登録が済んだ時点で数える。** invited_by は、その人が
    -- 招待リンク（＝招待コード）から登録したときにだけ入る。
    -- いまの利用状態では絞らない。あとで運営が誰かを止めたときに、
    -- 招待した人のランクまで下がってしまうため（ランクは下がらない決まり）。
    (SELECT COUNT(*) FROM members inv WHERE inv.invited_by = members.id) AS inviteCount,
    (SELECT COUNT(*) FROM members inv WHERE inv.invited_by = members.id AND julianday(inv.created_at) <= julianday(?)) AS legacyInviteCount
    FROM members WHERE id = ?`).bind(LEGACY_BENEFIT_CUTOFF,user.userId).first<Omit<MemberStats, 'rank' | 'level' | 'nextRankAt' | 'avatarUrl' | 'notifyIndustries' | 'industries'> & { industriesJson: string; notifyIndustriesJson: string; avatarKey: string; avatarVersion: number; legacyInviteCount:number }>();

  const baseMember = member ?? { memberNo: 0, displayName: user.displayName, nameKana: '', venue: '', company: '', companyKana: '', positionTitle: '', businessArea: '', primaryIndustry: '', industriesJson: '[]', notifyIndustriesJson: '[]', annualRevenueBand: '', facebookUrl: '', companyPr: '', avatarKey: '', avatarVersion: 0, termsAgreedAt: '', introCount: 0, receivedIntroCount: 0, inviteCount: 0, legacyInviteCount:0, dealCount: 0 };
  const { notifyIndustriesJson, industriesJson, legacyInviteCount, ...memberFields } = baseMember;
  const plan = await getPlanSummary(user.userId);
  const stats = calculateRank({ ...memberFields, memberId: user.userId, industries: memberIndustryLabels(industriesJson, baseMember.primaryIndustry), notifyIndustries: parseStringArray(notifyIndustriesJson), avatarUrl: avatarUrl(user.userId, baseMember.avatarKey, baseMember.avatarVersion),
    plan: plan.activePlan, paid: plan.paid, planPeriodEnd: plan.planPeriodEnd, adminPlan: plan.adminPlan,
    campaignPlan: plan.campaign, campaignUntil: plan.campaignUntil,
    contractedPlan: plan.contracted, bonusPlan: plan.bonus, bonusPeriodEnd: plan.bonusPeriodEnd ?? '',
    requestsThisMonth: plan.requestsThisMonth, requestLimit: plan.requestLimit,
  }, isAdminEmail(user.email),Number(legacyInviteCount??0));
  const blockedIds = await (await import('./moderation')).blockedMemberIds(user.userId);
  const requests = requestsResult.results.filter((row) => !blockedIds.has(row.authorId)).map(({ authorId, authorAvatarKey, authorAvatarVersion, industryTagsJson, keywordsJson, imageVersion, imageCount, videoVersion, ...request }) => ({
    ...request,
    sample: false,
    mine: authorId === user.userId,
    videoUrl: requestVideoUrl(request.id, videoVersion),
    imageUrls: Array.from({ length: Math.max(0, imageCount) }, (_, index) => requestImageUrl(request.id, imageVersion, 'full', index)),
    industryTags: parseStringArray(industryTagsJson),
    keywords: parseStringArray(keywordsJson),
    thumbUrl: requestImageUrl(request.id, imageVersion, 'thumb'),
    imageUrl: requestImageUrl(request.id, imageVersion, 'full'),
    authorAvatarUrl: avatarUrl(authorId, authorAvatarKey, authorAvatarVersion),
  }));
  // 固定の見本を混ぜず、保存済みの投稿だけを返す。履歴やジャンル件数も実投稿に揃う。
  return { requests, stats, ads: await listActiveAds(user.userId) };
}

/** Private preference: neither the public profile nor industry notifications read these values. */
export async function getMemberRecommendationKeywords(memberId: string): Promise<RecommendationKeywords> {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT recommendation_keywords AS value FROM members WHERE id = ?')
    .bind(memberId).first<{ value: string }>();
  return readRecommendationKeywords(row?.value);
}

export async function setMemberRecommendationKeywords(memberId: string, keywords: RecommendationKeywords): Promise<boolean> {
  await ensureDatabase();
  const row = await env.DB.prepare(
    "UPDATE members SET recommendation_keywords = ? WHERE id = ? AND membership_status = 'active' RETURNING id",
  ).bind(JSON.stringify(keywords), memberId).first<{ id: string }>();
  return Boolean(row);
}

export async function updateMemberProfile(user: SessionUser, input: { displayName: string; nameKana: string; company: string; companyKana: string; venue?: string; positionTitle: string; businessArea: string; industries: string[]; notifyIndustries: string[]; annualRevenueBand: string; facebookUrl: string; companyPr: string; avatar?: { bytes: ArrayBuffer; contentType: string } }) {
  await upsertMember(user);
  const existing = await env.DB.prepare('SELECT avatar_key AS avatarKey, avatar_version AS avatarVersion, venue FROM members WHERE id = ?')
    .bind(user.userId).first<{ avatarKey: string; avatarVersion: number; venue: string }>();
  if (!existing) throw new Error('会員情報が見つかりませんでした。');
  // 会場は画面から外した。新しい画面は送らないので、すでに入っている値は残す。
  // 古いアプリが会場を送ってきたときだけ、その値で上書きする。
  const venue = input.venue ?? existing.venue ?? '';
  const avatarKey = input.avatar ? `member-photos/${user.userId}/update-${crypto.randomUUID()}` : existing.avatarKey;
  const avatarVersion = input.avatar ? newMediaVersion(existing.avatarVersion) : existing.avatarVersion;
  if (input.avatar) {
    await env.AVATARS.put(avatarKey, input.avatar.bytes, {
      httpMetadata: { contentType: input.avatar.contentType },
      customMetadata: { ownerId: user.userId },
    });
  }
  // 写真を選び直したときだけ世代を変える。運営や別端末の更新が先なら上書きしない。
  const avatarSet = input.avatar ? ', avatar_key = ?, avatar_version = ?' : '';
  const avatarGuard = input.avatar ? ' AND avatar_key = ? AND avatar_version = ?' : '';
  const result = await env.DB.prepare(`UPDATE members SET display_name = ?, name_kana = ?,
    company = ?, company_kana = ?, venue = ?, position_title = ?,
    business_area = ?, primary_industry = ?, industries_json = ?, notify_industries = ?, annual_revenue_band = ?,
    facebook_url = ?, company_pr = ?${avatarSet} WHERE id = ?${avatarGuard}`)
    .bind(input.displayName, input.nameKana,
      input.company, input.companyKana, venue, input.positionTitle, input.businessArea,
      input.industries[0] ?? '', JSON.stringify(input.industries), JSON.stringify(input.notifyIndustries), input.annualRevenueBand,
      cleanFacebookUrl(input.facebookUrl), input.companyPr, ...(input.avatar ? [avatarKey, avatarVersion] : []), user.userId,
      ...(input.avatar ? [existing.avatarKey, existing.avatarVersion] : [])).run();
  if (!result.meta.changes) {
    if (input.avatar) await removeMediaObjects([avatarKey]);
    throw new Error('写真が別の画面で変更されました。開き直してお試しください。');
  }
  if (input.avatar) await removeMediaObjects([existing.avatarKey]);
  await env.DB.prepare('UPDATE line_data_origins SET name_from_line=0 WHERE member_id=?').bind(user.userId).run();
  const current = input.avatar ? { avatarKey, avatarVersion } : await env.DB.prepare('SELECT avatar_key AS avatarKey, avatar_version AS avatarVersion FROM members WHERE id = ?')
    .bind(user.userId).first<{ avatarKey: string; avatarVersion: number }>();
  return avatarUrl(user.userId, current?.avatarKey ?? '', current?.avatarVersion ?? 0);
}

export type RequestImageUpload = { thumb: { bytes: ArrayBuffer; contentType: string }; full: { bytes: ArrayBuffer; contentType: string } };
/** 動画は端末側で圧縮ずみのものを1本だけ受け取る。サーバーでは変換しない。 */
export type RequestVideoUpload = { bytes: ArrayBuffer; contentType: string };

export async function createRequest(user: SessionUser, input: { category: string; intent?: WorkIntent; title: string; description: string; budgetLabel: string; budgetBand: string; area: string; industryTags: string[]; keywords?: string[]; deadline: string; images?: RequestImageUpload[]; video?: RequestVideoUpload | null }) {
  await upsertMember(user);
  const blocked = (await import('@/app/request-policy')).objectionableContentMessage(`${input.title}\n${input.description}`);
  if (blocked) throw new Error(blocked);
  const requestPlan = await getPlanState(user.userId);
  const requestCap = limits(requestPlan).requestsPerMonth;
  if (requestCap !== UNLIMITED && await countRequestsThisMonth(user.userId) >= requestCap) {
    throw new Error(`いまのプランで投稿できる案件は月${requestCap}件までです。今月分はすでに投稿済みです。`);
  }
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  // 縮小は投稿する人の端末で済ませてある。サーバーでは変換しない（Workersの計算時間は従量）。
  // 何枚まで付けられるかはランクで決まる。画面ではなく、ここで切り詰める。
  const level = await getMemberBenefitLevel(user.userId);
  const images = (input.images ?? []).slice(0, photoLimit(level));
  let imageVersion = 0;
  if (images.length) {
    imageVersion = Date.now();
    await Promise.all(images.flatMap((image: RequestImageUpload, index: number) => [
      env.AVATARS.put(requestImageKey(id, 'thumb', index), image.thumb.bytes, {
        httpMetadata: { contentType: image.thumb.contentType },
        customMetadata: { ownerId: user.userId, requestId: id },
      }),
      env.AVATARS.put(requestImageKey(id, 'full', index), image.full.bytes, {
        httpMetadata: { contentType: image.full.contentType },
        customMetadata: { ownerId: user.userId, requestId: id },
      }),
    ]));
  }
  // 動画はPLATINUM以上の特典。画面ではなくここで止める。
  let videoVersion = 0;
  let videoType = '';
  if (input.video && canPostVideo(level)) {
    videoVersion = Date.now();
    videoType = input.video.contentType;
    await env.AVATARS.put(requestVideoKey(id), input.video.bytes, {
      httpMetadata: { contentType: videoType },
      customMetadata: { ownerId: user.userId, requestId: id },
    });
  }
  // 募集期限は任意。未設定なら期限なし。投稿自体は期限で消えない。
  const deadline = recruitmentDeadline(input.deadline);
  await env.DB.prepare('INSERT INTO requests (id, author_id, category, work_intent, title, description, budget_label, budget_band, area, industry_tags, keywords, deadline, status, image_version, image_count, video_version, video_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.userId, input.category, input.intent ?? 'seek-work', input.title, input.description.slice(0, descriptionLimit(level)), input.budgetLabel, toBudgetBand(input.budgetBand), input.area, JSON.stringify(input.industryTags), JSON.stringify(input.keywords ?? []), deadline, 'open', imageVersion, images.length, videoVersion, videoType, createdAt).run();
  await recordFollowPublication('request',id,user.userId).catch(() => undefined);
  await sendMatchingPushNotifications(user.userId, { id, title: input.title, industryTags: input.industryTags }).catch(() => undefined);
  await sendMatchingMobileNotifications(user.userId, { id, title: input.title, industryTags: input.industryTags }).catch(() => undefined);
  // メールは**通知を許可していない人にも届く道**。プッシュとは別に送る。
  await sendMatchingRequestMails(user.userId, {
    id, title: input.title, industryTags: input.industryTags, authorName: user.displayName,
  }).catch(() => undefined);
  // **何人に届いたかを返す。** 出した人にいちばん効くのは「届いている」実感で、
  // それが返らないと2件目が出ない。数えるだけなので、通知が失敗しても返す。
  const reached = await countMatchingMembers(user.userId, input.industryTags).catch(() => 0);
  return { id, reached };
}

/**
 * その案件の業種を「おすすめに出したい業種」にしている会員の数。
 * **投稿した本人は数えない。** 自分に届いても意味がない。
 */
async function countMatchingMembers(authorId: string, industryTags: string[]) {
  if (!industryTags.length) return 0;
  const now = new Date().toISOString();
  const rows = await env.DB.prepare(`SELECT notify_industries AS notifyIndustriesJson FROM members
    WHERE id != ? AND (membership_status = 'active'
      OR (membership_status = 'past_due' AND membership_period_end > ?))`)
    .bind(authorId, now).all<{ notifyIndustriesJson: string }>();
  return rows.results.filter((row) => parseStringArray(row.notifyIndustriesJson)
    .some((industry) => notifyIndustryMatches(industry, industryTags))).length;
}

/**
 * 自分が出した案件を、新しい順に返す。マイページの「自分の投稿」に出す。
 *
 * 掲示板の一覧とは別に引く。掲示板は募集中のものを他人に見せる場所で、
 * ここは**期限が切れたものも含めて自分の記録を全部見せる**場所だから。
 */
export async function listMyRequests(user: SessionUser) {
  await upsertMember(user);
  const rows = await env.DB.prepare(`SELECT r.id, r.category, r.work_intent AS workIntent, r.title, r.description,
    r.budget_label AS budgetLabel, r.budget_band AS budgetBand, r.area, r.industry_tags AS industryTagsJson,
    r.keywords AS keywordsJson,
    r.deadline, r.status, r.image_version AS imageVersion, r.image_count AS imageCount,
    r.video_version AS videoVersion, r.created_at AS createdAt, r.extended_at AS extendedAt,
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id) AS introCount,
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id AND i.kind = 'self') AS offerCount,
    (SELECT COUNT(*) FROM introductions i WHERE i.request_id = r.id AND i.kind != 'self') AS referralCount
    FROM requests r WHERE r.author_id = ? ORDER BY r.created_at DESC`)
    .bind(user.userId).all<{ id: string; category: string; workIntent: WorkIntent; title: string; description: string;
      budgetLabel: string; budgetBand: string; area: string; industryTagsJson: string; keywordsJson: string; deadline: string; status: string;
      imageVersion: number; imageCount: number; videoVersion: number; createdAt: string;
      extendedAt: string; introCount: number; offerCount: number; referralCount: number }>();
  return rows.results.map(({ industryTagsJson, keywordsJson, imageVersion, imageCount, videoVersion, ...rest }) => ({
    ...rest,
    industryTags: parseStringArray(industryTagsJson),
    keywords: parseStringArray(keywordsJson),
    thumbUrl: requestImageUrl(rest.id, imageVersion, 'thumb'),
    imageCount,
    hasVideo: videoVersion > 0,
  }));
}

/**
 * 自分の案件を直す。
 *
 * **他人の投稿を書き替えられないよう、WHERE に author_id を入れる。**
 * 画面側で編集ボタンを出し分けるだけでは、APIを直接叩かれたときに守れない。
 * 写真は「選び直したときだけ」入れ替える。触らなければそのまま残る。
 */
export async function updateRequest(user: SessionUser, id: string, input: {
  category: string; intent?: WorkIntent; title: string; description: string; budgetLabel: string; budgetBand: string; area: string;
  industryTags: string[]; keywords?: string[]; deadline: string; status: string; images?: RequestImageUpload[];
}) {
  await upsertMember(user);
  const blocked = (await import('@/app/request-policy')).objectionableContentMessage(`${input.title}\n${input.description}`);
  if (blocked) throw new Error(blocked);
  const own = await env.DB.prepare('SELECT image_count AS imageCount, image_version AS imageVersion, keywords AS keywordsJson, description AS existingDescription FROM requests WHERE id = ? AND author_id = ?')
    .bind(id, user.userId).first<{ imageCount: number; imageVersion: number; keywordsJson: string;existingDescription:string }>();
  if (!own) throw new Error('この案件は編集できません。');
  const keywords = input.keywords ?? parseStringArray(own.keywordsJson);

  const level = await getMemberBenefitLevel(user.userId);
  const images = (input.images ?? []).slice(0, photoLimit(level));
  const immutable = Boolean(images.length) && await mediaRefsInstalled();
  const version = immutable ? newMediaVersion(own.imageVersion) : Date.now();
  const uuid = crypto.randomUUID();
  const previous = images.length ? await requestPhotoKeys(id, own.imageVersion, own.imageCount) : [];
  const keys = images.map((_, i) => ({
    full: immutable ? `request-images/${id}/update-${uuid}/${i}` : requestImageKey(id, 'full', i),
    thumb: immutable ? `request-thumbs/${id}/update-${uuid}/${i}` : requestImageKey(id, 'thumb', i),
  }));
  // 新しい世代だけを作り、従来の画像を上書きしない。複数の更新が重なっても、勝った版を消さない。
  const writes = await Promise.allSettled(images.flatMap((image, i) => [
    env.AVATARS.put(keys[i].thumb, image.thumb.bytes, {
      httpMetadata: { contentType: image.thumb.contentType }, customMetadata: { ownerId: user.userId, requestId: id },
    }),
    env.AVATARS.put(keys[i].full, image.full.bytes, {
      httpMetadata: { contentType: image.full.contentType }, customMetadata: { ownerId: user.userId, requestId: id },
    }),
  ]));
  const keyList = (set: typeof keys) => set.flatMap((p) => [p.full, p.thumb]);
  if (writes.some((write) => write.status === 'rejected')) {
    if (immutable) await removeMediaObjects(keyList(keys));
    throw new Error('写真を保存できませんでした。');
  }
  const updated = env.DB.prepare(`UPDATE requests SET category = CASE WHEN ? IS NULL THEN ? ELSE category END, work_intent = COALESCE(?, work_intent), title = ?, description = ?,
    budget_label = ?, budget_band = ?, area = ?, industry_tags = ?, keywords = ?, deadline = ?, status = ?${images.length ? ', image_version = ?, image_count = ?' : ''}
    WHERE id = ? AND author_id = ?${immutable ? ' AND image_version = ?' : ''}`)
    .bind(input.intent ?? null, input.category, input.intent ?? null, input.title, input.description.slice(0, Math.max(descriptionLimit(level),own.existingDescription.length)),
      input.budgetLabel, toBudgetBand(input.budgetBand), input.area, JSON.stringify(input.industryTags), JSON.stringify(keywords),
      recruitmentDeadline(input.deadline),
      input.status === 'closed' ? 'closed' : 'open', ...(images.length ? [version, images.length] : []), id, user.userId,
      ...(immutable ? [own.imageVersion] : []));
  const [result] = immutable ? await env.DB.batch([updated, refWrite(id, 'request-photos', version, keys)]) : [await updated.run()];
  if (!result.meta.changes) {
    if (immutable) await removeMediaObjects(keyList(keys));
    throw new Error('案件が別の画面で変更されました。開き直してお試しください。');
  }
  await removeMediaObjects(keyList(previous).filter((old) => !keyList(keys).includes(old)));
}

/**
 * 自分の案件を消す。ぶら下がっているやり取りと紹介も一緒に消す。
 *
 * 順番が要る。子（コメント・紹介）を先に消さないと外部キーで止まる。
 * D1に `ON DELETE CASCADE` は入っていないので、ここで面倒を見る。
 */
export async function deleteRequest(user: SessionUser, id: string) {
  await upsertMember(user);
  const own = await env.DB.prepare('SELECT id, image_count AS imageCount, image_version AS imageVersion, video_version AS videoVersion FROM requests WHERE id = ? AND author_id = ?')
    .bind(id, user.userId).first<{ id: string; imageCount: number; imageVersion: number; videoVersion: number }>();
  if (!own) throw new Error('この案件は削除できません。');
  const related = await env.DB.prepare("SELECT n.image_key AS key FROM introduction_messages n JOIN introductions i ON i.id = n.introduction_id WHERE i.request_id = ? AND n.image_key <> ''").bind(id).all<{ key: string }>();
  const keys = [...await requestMediaObjectKeys(own), ...related.results.map((row) => row.key)];

  await env.DB.batch([
    env.DB.prepare('DELETE FROM request_reports WHERE request_id = ?').bind(id),
    env.DB.prepare('DELETE FROM request_comments WHERE request_id = ?').bind(id),
    // やり取りは紹介にぶら下がっている。**紹介より先に消す。**
    env.DB.prepare('DELETE FROM introduction_messages WHERE introduction_id IN (SELECT id FROM introductions WHERE request_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM introductions WHERE request_id = ?').bind(id),
    env.DB.prepare('DELETE FROM requests WHERE id = ? AND author_id = ?').bind(id, user.userId),
    ...await deleteMediaRefs(id, 'request'),
  ]);

  // R2の後片づけ。ここが失敗しても投稿は消えているので、握りつぶしてよい。
  await removeMediaObjects(keys);
}

export async function savePushSubscription(user: SessionUser, subscription: PushSubscription) {
  await upsertMember(user);
  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO push_subscriptions (endpoint, member_id, p256dh, auth, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh,
      auth = excluded.auth, updated_at = excluded.updated_at`)
    .bind(subscription.endpoint, user.userId, subscription.keys.p256dh, subscription.keys.auth, now, now).run();
}

export async function deletePushSubscription(user: SessionUser, endpoint: string) {
  await upsertMember(user);
  await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?').bind(endpoint, user.userId).run();
}

/**
 * オファーを送る。
 *
 * 種類が2つある。**知り合いを紹介するのは無料、自社で請け負う（受注）は有料。**
 * 前者は場に人を差し出すギブなので止めない。後者は自分の商売そのものなので、
 * その入口をプランの値打ちにしている。
 *
 * **止めているのはここ。** 画面でボタンを出し分けるだけでは、APIを直接
 * 叩かれたときに守れない。
 */
export async function createIntroduction(user: SessionUser, input: { requestId: string; personName: string; personCompany: string; relationship: string; fitReason: string; kind?: OfferKind }) {
  await upsertMember(user);
  const kind: OfferKind = input.kind === 'self' ? 'self' : 'referral';
  if (kind === 'self' && !can(await getPlanState(user.userId), 'self_offer')) {
    throw new Error(`${PAYWALL}オファー（自社で請け負う）は、スタンダードプランでお送りいただけます。リファラル（知り合いのご紹介）は、無料プランのままお使いいただけます。`);
  }
  const request = await env.DB.prepare('SELECT id, title, author_id AS authorId FROM requests WHERE id = ? AND status = ?')
    .bind(input.requestId, 'open').first<{ id: string; title: string; authorId: string }>();
  if (!request) throw new Error('募集が終了しているか、見つかりません。');
  await (await import('./moderation')).assertCanContact(user.userId, request.authorId);
  const offerBlocked = (await import('@/app/request-policy')).objectionableContentMessage(`${input.personName}\n${input.personCompany}\n${input.relationship}\n${input.fitReason}`);
  if (offerBlocked) throw new Error(offerBlocked);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  // 自分の投稿に自分でオファーは通常できないが、念のため自分あてには
  // 知らせない（届いても意味がないメールになるため）。
  const isSelfPost = request.authorId === user.userId;
  // このオファーがすぐ知らせる1件目かどうかは、送る直前に決める。**先に決めておく**
  // ことで、行を作った直後に別のオファーが割り込んでも、二重にすぐ知らせない。
  const notifyNow = !isSelfPost && await claimImmediateOfferSlot(request.authorId);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO introductions (id, request_id, introducer_id, person_name, person_company, relationship, fit_reason, consent_confirmed, status, created_at, kind, notified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, input.requestId, user.userId, input.personName, input.personCompany, input.relationship, input.fitReason, 1, 'proposed', createdAt, kind, (notifyNow || isSelfPost) ? 1 : 0),
    env.DB.prepare('UPDATE members SET intro_count = intro_count + 1 WHERE id = ?').bind(user.userId),
  ]);
  if (!isSelfPost) await sendLineNotice(request.authorId, 'offer', `offer:${id}`).catch(() => undefined);
  if (notifyNow) await sendOfferMail(request.authorId, user.displayName, request.title).catch(() => undefined);
  return id;
}

/**
 * プランが足りないときのエラーの印。
 *
 * 画面はこの印を見て「プランを上げませんか」の案内を出す。文言そのもので
 * 判定すると、言葉を直したとたんに案内が出なくなるため。
 */
export const PAYWALL = '[plan]';

/**
 * 広告へオファーを送る。
 *
 * 線引きは案件と同じ。**知り合いの紹介は無料、自社で請け負うのは有料。**
 * 宛先が広告になっただけで、送る人にとっての意味は変わらないため。
 */
export async function createAdIntroduction(user: SessionUser, input: { adId: string; personName: string; personCompany: string; relationship: string; fitReason: string; kind?: OfferKind }) {
  await upsertMember(user);
  const kind: OfferKind = input.kind === 'self' ? 'self' : 'referral';
  if (kind === 'self' && !can(await getPlanState(user.userId), 'self_offer')) {
    throw new Error(`${PAYWALL}オファー（自社で請け負う）は、スタンダードプランでお送りいただけます。リファラル（知り合いのご紹介）は、無料プランのままお使いいただけます。`);
  }
  // いま出ている枠にだけ送れる。終わった広告に送っても相手は気づかない。
  const ad = await env.DB.prepare(`SELECT id, member_id AS memberId, title FROM ad_slots
    WHERE id = ? AND status = 'active' AND start_date <= ? AND end_date >= ?`)
    .bind(input.adId, today(), today()).first<{ id: string; memberId: string; title: string }>();
  if (!ad) throw new Error('この広告は掲載が終わっているか、見つかりません。');
  if (ad.memberId === user.userId) throw new Error('ご自身の広告にはオファーできません。');
  await (await import('./moderation')).assertCanContact(user.userId, ad.memberId);
  const adOfferBlocked = (await import('@/app/request-policy')).objectionableContentMessage(`${input.personName}\n${input.personCompany}\n${input.relationship}\n${input.fitReason}`);
  if (adOfferBlocked) throw new Error(adOfferBlocked);

  const id = crypto.randomUUID();
  // このオファーがすぐ知らせる1件目かどうかは、送る直前に決める（createIntroduction と同じ）。
  const notifyNow = await claimImmediateOfferSlot(ad.memberId);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO ad_introductions
      (id, ad_id, introducer_id, person_name, person_company, relationship, fit_reason, kind, created_at, notified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, input.adId, user.userId, input.personName, input.personCompany, input.relationship, input.fitReason, kind, new Date().toISOString(), notifyNow ? 1 : 0),
    env.DB.prepare('UPDATE members SET intro_count = intro_count + 1 WHERE id = ?').bind(user.userId),
  ]);
  await sendLineNotice(ad.memberId, 'offer', `ad-offer:${id}`).catch(() => undefined);
  if (notifyNow) await sendOfferMail(ad.memberId, user.displayName, ad.title || '広告').catch(() => undefined);
  return `${AD_OFFER_PREFIX}${id}`;
}

/**
 * 自分の募集に届いたオファーの一覧。
 *
 * **無料プランには中身を渡さない。** 届いた件数と、どの募集に届いたかまでは
 * 見せる（そこが「上げようかな」の入口になる）が、誰を紹介されたのか・
 * 誰から届いたのかは空にして返す。画面で隠すだけだと、通信を覗けば読めてしまう。
 */
type ReceivedRow = Omit<ReceivedIntroduction, 'introducerAvatarUrl' | 'locked' | 'source'>
  & { introducerId: string; introducerAvatarKey: string; introducerAvatarVersion: number };

export async function getReceivedIntroductions(user: SessionUser): Promise<ReceivedIntroduction[]> {
  await upsertMember(user);
  const result = await env.DB.prepare(`SELECT i.id, i.request_id AS requestId, r.title AS requestTitle,
    r.category AS requestCategory, i.kind, i.person_name AS personName, i.person_company AS personCompany,
    i.relationship, i.fit_reason AS fitReason, i.status, i.created_at AS createdAt,
    m.display_name AS introducerName, m.company AS introducerCompany, m.venue AS introducerVenue, m.facebook_url AS introducerFacebookUrl,
    m.id AS introducerId, m.avatar_key AS introducerAvatarKey, m.avatar_version AS introducerAvatarVersion
    FROM introductions i
    JOIN requests r ON r.id = i.request_id
    JOIN members m ON m.id = i.introducer_id
    WHERE r.author_id = ?
    ORDER BY i.created_at DESC`)
    .bind(user.userId).all<ReceivedRow>();
  // 自分の広告に届いたぶん。表は別だが、受け取る人にとっては同じ「届いたオファー」。
  const adResult = await env.DB.prepare(`SELECT '${AD_OFFER_PREFIX}' || i.id AS id, i.ad_id AS requestId,
    a.title AS requestTitle, 'ad' AS requestCategory, i.kind, i.person_name AS personName,
    i.person_company AS personCompany, i.relationship, i.fit_reason AS fitReason,
    'proposed' AS status, i.created_at AS createdAt,
    m.display_name AS introducerName, m.company AS introducerCompany, m.venue AS introducerVenue, m.facebook_url AS introducerFacebookUrl,
    m.id AS introducerId, m.avatar_key AS introducerAvatarKey, m.avatar_version AS introducerAvatarVersion
    FROM ad_introductions i
    JOIN ad_slots a ON a.id = i.ad_id
    JOIN members m ON m.id = i.introducer_id
    WHERE a.member_id = ?
    ORDER BY i.created_at DESC`)
    .bind(user.userId).all<ReceivedRow>();

  const locked = !can(await getPlanState(user.userId), 'receive_introductions');
  const rows = [
    ...result.results.map((row) => ({ ...row, source: 'request' as const })),
    ...adResult.results.map((row) => ({ ...row, source: 'ad' as const })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return rows.map(({ introducerId, introducerAvatarKey, introducerAvatarVersion, ...introduction }) => {
    if (locked) {
      return {
        ...introduction,
        locked: true,
        personName: '',
        personCompany: '',
        relationship: '',
        fitReason: '',
        introducerName: '',
        introducerCompany: '',
        introducerVenue: '',
        introducerAvatarUrl: '',
        introducerFacebookUrl: '',
      };
    }
    return {
      ...introduction,
      locked: false,
      introducerAvatarUrl: avatarUrl(introducerId, introducerAvatarKey, introducerAvatarVersion),
    };
  });
}

/**
 * その紹介を読み書きしてよい2人かどうかを確かめ、相手が誰かを返す。
 *
 * **読むときも書くときも、必ずここを通す。** 画面を出し分けるだけでは、
 * URLを直接叩かれたときに他人の紹介のやり取りが読めてしまう。
 * 紹介の中身は、投稿者と紹介者しか見てはいけない決まりになっている。
 */
async function introductionPartner(userId: string, introductionId: string) {
  const row = await env.DB.prepare(`SELECT i.introducer_id AS introducerId, r.author_id AS authorId,
      r.title AS requestTitle
    FROM introductions i JOIN requests r ON r.id = i.request_id WHERE i.id = ?`)
    .bind(introductionId).first<{ introducerId: string; authorId: string; requestTitle: string }>();
  if (!row) return null;
  if (userId !== row.introducerId && userId !== row.authorId) return null;
  return {
    ...row,
    partnerId: userId === row.introducerId ? row.authorId : row.introducerId,
    /** 自分が投稿者の側か。文言を出し分けるのに使う。 */
    isAuthor: userId === row.authorId,
  };
}

/**
 * 受け取った側がやり取りに入れるかどうか。
 *
 * オファーを**受け取る**のがスタンダードの値打ちなので、無料プランのまま
 * 中身を読んだり返事をしたりはできない。**送った側は無料でもずっと使える**。
 * 自分が出したオファーの続きが読めなくなるのは、さすがに筋が通らないため。
 */
async function requireOfferChatAccess(userId: string, isAuthor: boolean) {
  if (!isAuthor) return;
  if (can(await getPlanState(userId), 'receive_introductions')) return;
  throw new Error(`${PAYWALL}届いたオファーのやり取りは、スタンダードプランでご覧いただけます。`);
}

/**
 * 広告へのオファーで、読み書きしてよい2人かを確かめる。
 *
 * 案件の `introductionPartner()` と同じ役目。**表が分かれているだけで、
 * 守るものは同じ。** 広告を出した人とオファーした人しか読めない。
 */
async function adIntroductionPartner(userId: string, adIntroductionId: string) {
  const row = await env.DB.prepare(`SELECT i.introducer_id AS introducerId, a.member_id AS authorId,
      a.title AS requestTitle
    FROM ad_introductions i JOIN ad_slots a ON a.id = i.ad_id WHERE i.id = ?`)
    .bind(adIntroductionId).first<{ introducerId: string; authorId: string; requestTitle: string }>();
  if (!row) return null;
  if (userId !== row.introducerId && userId !== row.authorId) return null;
  return {
    ...row,
    partnerId: userId === row.introducerId ? row.authorId : row.introducerId,
    /** 自分が広告を出した側か。受け取る側なので、プランの関所はこちらに掛かる。 */
    isAuthor: userId === row.authorId,
  };
}

/** 紹介1件ぶんのやり取りを、古い順に返す。関係のない人には空ではなく例外。 */
export async function listIntroductionMessages(user: SessionUser, introductionId: string): Promise<IntroductionMessage[]> {
  await upsertMember(user);
  if (introductionId.startsWith(AD_OFFER_PREFIX)) return listAdIntroductionMessages(user, introductionId.slice(AD_OFFER_PREFIX.length));
  if (introductionId.startsWith(DIRECT_PREFIX)) return listDirectMessages(user, introductionId.slice(DIRECT_PREFIX.length));
  const access = await introductionPartner(user.userId, introductionId);
  if (!access) throw new Error('このやり取りは表示できません。');
  await requireOfferChatAccess(user.userId, access.isAuthor);
  const rows = await env.DB.prepare(`SELECT n.id, n.body, n.created_at AS createdAt, n.sender_id AS senderId, n.image_key AS imageKey,
      m.display_name AS senderName, m.avatar_key AS senderAvatarKey, m.avatar_version AS senderAvatarVersion
    FROM introduction_messages n JOIN members m ON m.id = n.sender_id
    WHERE n.introduction_id = ? ORDER BY n.created_at ASC`)
    .bind(introductionId).all<MessageRow>();
  return toMessages(rows.results, user.userId);
}

export const INTRODUCTION_MESSAGE_MAX = 1000;

/** 送るときに付けられる画像。端末でJPEGに焼き直したものが来る前提。 */
export type MessageImageUpload = { bytes: ArrayBuffer; contentType: string };

/**
 * 送る中身を整える。**画像だけのメッセージを認める。**
 * 写真を1枚だけ送りたい場面は多いので、そこで文章を強いない。
 */
function readMessageInput(body: string, image?: MessageImageUpload) {
  const text = body.trim().slice(0, INTRODUCTION_MESSAGE_MAX);
  if (!text && !image) throw new Error('メッセージを入力してください。');
  return { id: crypto.randomUUID(), text, now: new Date().toISOString(), imageKey: image ? '' : '' };
}

/**
 * 画像を置き場へ入れる。**行を作ったあとに呼ぶ**（鍵にメッセージのIDを使う）。
 * 入れられなければ、その行の image_key を空に戻す。画像の無いメッセージとして
 * 残るほうが、開けない画像が残るよりよい。
 */
async function putMessageImage(table: string, messageId: string, memberId: string, image: MessageImageUpload) {
  try {
    await env.AVATARS.put(messageImageKey(messageId), image.bytes, {
      httpMetadata: { contentType: image.contentType },
      customMetadata: { ownerId: memberId },
    });
  } catch (error) {
    console.error('message image put failed', error);
    await env.DB.prepare(`UPDATE ${table} SET image_key = '' WHERE id = ?`).bind(messageId).run();
  }
}

/** メールと通知に出す短い言い方。画像だけのときに本文が空になるため。 */
function messagePreview(text: string, hasImage: boolean) {
  return text || (hasImage ? '画像が届きました' : '');
}

/** やり取りを1つ送る。送れるのは投稿者と紹介者の2人だけ。 */
export async function addIntroductionMessage(user: SessionUser, introductionId: string, body: string, image?: MessageImageUpload) {
  await upsertMember(user);
  if (introductionId.startsWith(AD_OFFER_PREFIX)) return addAdIntroductionMessage(user, introductionId.slice(AD_OFFER_PREFIX.length), body, image);
  if (introductionId.startsWith(DIRECT_PREFIX)) return addDirectMessage(user, introductionId.slice(DIRECT_PREFIX.length), body, image);
  const access = await introductionPartner(user.userId, introductionId);
  if (!access) throw new Error('このやり取りには書き込めません。');
  await requireOfferChatAccess(user.userId, access.isAuthor);
  await (await import('./moderation')).assertCanContact(user.userId, access.partnerId);
  const { id, text, now } = readMessageInput(body, image);
  const blockedMessage = (await import('@/app/request-policy')).objectionableContentMessage(text);
  if (blockedMessage) throw new Error(blockedMessage);
  await env.DB.prepare('INSERT INTO introduction_messages (id, introduction_id, sender_id, body, image_key, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, introductionId, user.userId, text, image ? messageImageKey(id) : '', now).run();
  if (image) await putMessageImage('introduction_messages', id, user.userId, image);
  // 相手に知らせる。届かなくてもやり取りは残るので、失敗は握りつぶす。
  const preview = messagePreview(text, Boolean(image));
  await sendIntroductionMessageNotice(access.partnerId).catch(() => undefined);
  await sendLineNotice(access.partnerId, 'message', `message:${id}`).catch(() => undefined);
  await sendMessageMail(access.partnerId, user.displayName, access.requestTitle, preview).catch(() => undefined);
  return listIntroductionMessages(user, introductionId);
}

/**
 * メッセージ1通を探す。**3つの表を順に見る。**
 *
 * やり取りの入れ物が3つある（案件のオファー／広告のオファー／じかのやり取り）。
 * IDだけを渡されたときに、どの表のものかは分からないので、順に当たる。
 * IDはUUIDなので、別の表とぶつかることはない。
 */
const MESSAGE_TABLES = [
  { table: 'introduction_messages', thread: 'introduction_id' },
  { table: 'ad_introduction_messages', thread: 'ad_introduction_id' },
  { table: 'direct_messages', thread: 'pair_key' },
] as const;

async function findMessage(messageId: string) {
  for (const { table, thread } of MESSAGE_TABLES) {
    const row = await env.DB.prepare(`SELECT id, sender_id AS senderId, image_key AS imageKey,
        created_at AS createdAt, ${thread} AS threadKey FROM ${table} WHERE id = ?`)
      .bind(messageId).first<{ id: string; senderId: string; imageKey: string; createdAt: string; threadKey: string }>();
    if (row) return { ...row, table, thread };
  }
  return null;
}

/**
 * 自分が送ったメッセージを消す。**取り消せない。**
 *
 * 消せるのは**送った本人だけ**。受け取った側が相手の発言を消せると、
 * 言った言わないの証拠を片方が握れてしまう。
 *
 * 付いていた画像も一緒に消す。置き場に残しても、もう誰も開けない。
 */
export async function deleteMessage(user: SessionUser, messageId: string) {
  await ensureDatabase();
  const found = await findMessage(messageId);
  if (!found) throw new Error('そのメッセージは見つかりませんでした。');
  if (found.senderId !== user.userId) throw new Error('ご自身が送ったメッセージだけ削除できます。');
  await env.DB.prepare(`DELETE FROM ${found.table} WHERE id = ? AND sender_id = ?`)
    .bind(messageId, user.userId).run();
  if (found.imageKey) {
    await env.AVATARS.delete(found.imageKey).catch((error) => console.error('message image delete failed', error));
  }
}

/**
 * メッセージに付いた画像を読む。**当人2人しか読めない。**
 *
 * 読めるかどうかは、そのやり取りを読めるかどうかと同じ判断にする
 * （`listIntroductionMessages` を通す）。ここで別の条件を書くと、
 * 画面では見えないのに画像だけ開ける、という穴ができる。
 */
export async function readMessageImage(user: SessionUser, messageId: string) {
  await ensureDatabase();
  const found = await findMessage(messageId);
  if (!found?.imageKey) return null;
  if (messageImageExpired(found.createdAt)) return null;

  // やり取りを読む権利があるかを、いつもの経路で確かめる。
  const chatId = found.table === 'ad_introduction_messages' ? `${AD_OFFER_PREFIX}${found.threadKey}`
    : found.table === 'direct_messages' ? `${DIRECT_PREFIX}${otherInPair(found.threadKey, user.userId)}`
    : found.threadKey;
  const messages = await listIntroductionMessages(user, chatId).catch(() => null);
  if (!messages?.some((message) => message.id === messageId)) return null;

  const object = await env.AVATARS.get(found.imageKey);
  if (!object) return null;
  return { body: object.body, contentType: object.httpMetadata?.contentType || 'image/jpeg' };
}

/** `a|b` の鍵から、自分ではないほうを取り出す。 */
function otherInPair(pairKey: string, userId: string) {
  const [a, b] = pairKey.split('|');
  return a === userId ? b : a;
}

/** 広告へのオファー1件ぶんのやり取り。読めるのは広告主とオファーした人だけ。 */
async function listAdIntroductionMessages(user: SessionUser, id: string): Promise<IntroductionMessage[]> {
  const access = await adIntroductionPartner(user.userId, id);
  if (!access) throw new Error('このやり取りは表示できません。');
  await requireOfferChatAccess(user.userId, access.isAuthor);
  const rows = await env.DB.prepare(`SELECT n.id, n.body, n.created_at AS createdAt, n.sender_id AS senderId, n.image_key AS imageKey,
      m.display_name AS senderName, m.avatar_key AS senderAvatarKey, m.avatar_version AS senderAvatarVersion
    FROM ad_introduction_messages n JOIN members m ON m.id = n.sender_id
    WHERE n.ad_introduction_id = ? ORDER BY n.created_at ASC`)
    .bind(id).all<MessageRow>();
  return toMessages(rows.results, user.userId);
}

/**
 * 会員どうしのじかのやり取りを、古い順に返す。
 *
 * `chatId` は `dm:<相手のID>`。**やり取りそのもののIDは持たない**ので、
 * 相手が分かれば読める。読めるのは当人2人だけ（鍵に自分のIDが入っている）。
 */
async function listDirectMessages(user: SessionUser, partnerId: string): Promise<IntroductionMessage[]> {
  if (!partnerId || partnerId === user.userId) throw new Error('このやり取りは表示できません。');
  const pairKey = directPairKey(user.userId, partnerId);
  const rows = await env.DB.prepare(`SELECT n.id, n.body, n.created_at AS createdAt, n.sender_id AS senderId, n.image_key AS imageKey,
      m.display_name AS senderName, m.avatar_key AS senderAvatarKey, m.avatar_version AS senderAvatarVersion
    FROM direct_messages n JOIN members m ON m.id = n.sender_id
    WHERE n.pair_key = ? ORDER BY n.created_at ASC`)
    .bind(pairKey).all<MessageRow>();
  return toMessages(rows.results, user.userId);
}

/**
 * 会員どうしのじかのやり取りを1つ送る。
 *
 * **やり取りそのものは止めない。回数で切る。**
 *
 * - 返事はいつでも無制限。話しかけられた人が返せないと、送った側にも何も
 *   返ってこない。無料の人を黙らせるのは、場そのものを止めることになる
 * - すでに話している相手も無制限。1本の話の途中で止まるのがいちばん困る
 * - 数えるのは**その月に自分から新しく話しかけた人数**だけ。無料は月3人まで
 *   （`planLimits.newChatsPerMonth`）。売り込みに使い倒すところが有料になる
 *
 * 上限は `app/entitlements.ts` の1か所にある。プラン表（マイページ）も同じ
 * ところを見ているので、片方だけ直して食い違うことがない。
 */
async function addDirectMessage(user: SessionUser, partnerId: string, body: string, image?: MessageImageUpload) {
  if (!partnerId || partnerId === user.userId) throw new Error('このやり取りには書き込めません。');
  const partner = await env.DB.prepare(`SELECT id, display_name AS displayName, membership_status AS status,
      membership_period_end AS periodEnd FROM members WHERE id = ?`)
    .bind(partnerId).first<{ id: string; displayName: string; status: MembershipStatus; periodEnd: string }>();
  if (!partner || !canUseMembership(normalizeMembershipStatus(partner.status), partner.periodEnd)) {
    throw new Error('この会員には、いまメッセージをお送りいただけません。');
  }
  await (await import('./moderation')).assertCanContact(user.userId, partnerId);
  const pairKey = directPairKey(user.userId, partnerId);
  const already = await env.DB.prepare('SELECT id FROM direct_messages WHERE pair_key = ? LIMIT 1')
    .bind(pairKey).first<{ id: string }>();
  // 数えるのは**新しく話しかけるときだけ**。始まっている話への返事は止めない。
  if (!already) {
    const cap = planLimits[currentPlan(await getPlanState(user.userId))].newChatsPerMonth;
    if (cap !== UNLIMITED) {
      const started = await countNewChatsThisMonth(user.userId);
      if (started >= cap) {
        throw new Error(`${PAYWALL}新しくメッセージをお送りできるのは、無料プランでは月${cap}人までです。今月はあと0人です。お返事と、すでにやり取りしている方へのメッセージは、いつでもお送りいただけます。`);
      }
    }
  }
  const { id, text, now } = readMessageInput(body, image);
  const blockedDirect = (await import('@/app/request-policy')).objectionableContentMessage(text);
  if (blockedDirect) throw new Error(blockedDirect);
  await env.DB.prepare(`INSERT INTO direct_messages (id, pair_key, sender_id, recipient_id, body, image_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, pairKey, user.userId, partnerId, text, image ? messageImageKey(id) : '', now).run();
  if (image) await putMessageImage('direct_messages', id, user.userId, image);
  const preview = messagePreview(text, Boolean(image));
  await sendDirectMessageNotice(partnerId).catch(() => undefined);
  await sendLineNotice(partnerId, 'message', `message:${id}`).catch(() => undefined);
  await sendMessageMail(partnerId, user.displayName, '', preview).catch(() => undefined);
  return listDirectMessages(user, partnerId);
}

/** 広告へのオファーに1つ書く。書けるのは広告主とオファーした人だけ。 */
async function addAdIntroductionMessage(user: SessionUser, adIntroductionId: string, body: string, image?: MessageImageUpload) {
  const access = await adIntroductionPartner(user.userId, adIntroductionId);
  if (!access) throw new Error('このやり取りには書き込めません。');
  await requireOfferChatAccess(user.userId, access.isAuthor);
  await (await import('./moderation')).assertCanContact(user.userId, access.partnerId);
  const { id, text, now } = readMessageInput(body, image);
  const blockedAdMessage = (await import('@/app/request-policy')).objectionableContentMessage(text);
  if (blockedAdMessage) throw new Error(blockedAdMessage);
  await env.DB.prepare('INSERT INTO ad_introduction_messages (id, ad_introduction_id, sender_id, body, image_key, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, adIntroductionId, user.userId, text, image ? messageImageKey(id) : '', now).run();
  if (image) await putMessageImage('ad_introduction_messages', id, user.userId, image);
  // 相手に知らせる。届かなくてもやり取りは残るので、失敗は握りつぶす。
  const preview = messagePreview(text, Boolean(image));
  await sendIntroductionMessageNotice(access.partnerId).catch(() => undefined);
  await sendLineNotice(access.partnerId, 'message', `message:${id}`).catch(() => undefined);
  await sendMessageMail(access.partnerId, user.displayName, access.requestTitle, preview).catch(() => undefined);
  return listAdIntroductionMessages(user, id);
}

/** 自分が出した紹介の一覧。相手（投稿者）とやり取りするための入口。 */
type SentRow = Omit<SentIntroduction, 'authorAvatarUrl' | 'source'>
  & { authorId: string; authorAvatarKey: string; authorAvatarVersion: number };

export async function getSentIntroductions(user: SessionUser): Promise<SentIntroduction[]> {
  await upsertMember(user);
  const rows = await env.DB.prepare(`SELECT i.id, i.request_id AS requestId, r.title AS requestTitle,
      r.category AS requestCategory, i.kind, i.person_name AS personName, i.person_company AS personCompany,
      i.relationship, i.fit_reason AS fitReason, i.created_at AS createdAt,
      m.display_name AS authorName, m.company AS authorCompany, m.venue AS authorVenue,
      m.facebook_url AS authorFacebookUrl, m.id AS authorId,
      m.avatar_key AS authorAvatarKey, m.avatar_version AS authorAvatarVersion,
      (SELECT COUNT(*) FROM introduction_messages n WHERE n.introduction_id = i.id) AS messageCount
    FROM introductions i
    JOIN requests r ON r.id = i.request_id
    JOIN members m ON m.id = r.author_id
    WHERE i.introducer_id = ?
    ORDER BY i.created_at DESC`)
    .bind(user.userId).all<SentRow>();
  // 広告へ出したぶん。出した人にとっては、宛先が違うだけの同じオファー。
  const adRows = await env.DB.prepare(`SELECT '${AD_OFFER_PREFIX}' || i.id AS id, i.ad_id AS requestId,
      a.title AS requestTitle, 'ad' AS requestCategory, i.kind, i.person_name AS personName,
      i.person_company AS personCompany, i.relationship, i.fit_reason AS fitReason, i.created_at AS createdAt,
      m.display_name AS authorName, m.company AS authorCompany, m.venue AS authorVenue,
      m.facebook_url AS authorFacebookUrl, m.id AS authorId,
      m.avatar_key AS authorAvatarKey, m.avatar_version AS authorAvatarVersion,
      (SELECT COUNT(*) FROM ad_introduction_messages n WHERE n.ad_introduction_id = i.id) AS messageCount
    FROM ad_introductions i
    JOIN ad_slots a ON a.id = i.ad_id
    JOIN members m ON m.id = a.member_id
    WHERE i.introducer_id = ?
    ORDER BY i.created_at DESC`)
    .bind(user.userId).all<SentRow>();

  return [
    ...rows.results.map((row) => ({ ...row, source: 'request' as const })),
    ...adRows.results.map((row) => ({ ...row, source: 'ad' as const })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ authorId, authorAvatarKey, authorAvatarVersion, ...row }) => ({
      ...row,
      authorAvatarUrl: avatarUrl(authorId, authorAvatarKey, authorAvatarVersion),
    }));
}

export async function getMemberAvatar(memberId: string) {
  await ensureDatabase();
  const member = await env.DB.prepare('SELECT avatar_key AS avatarKey FROM members WHERE id = ?')
    .bind(memberId).first<{ avatarKey: string }>();
  if (!member?.avatarKey) return null;
  return env.AVATARS.get(member.avatarKey);
}

export async function getAttendanceData(user: SessionUser) {
  await upsertMember(user);
  const eventsResult = await env.DB.prepare(`SELECT id, meeting_date AS meetingDate,
    meeting_name AS meetingName, venue, created_at AS createdAt
    FROM attendance_events WHERE owner_id = ? ORDER BY meeting_date DESC, created_at DESC`)
    .bind(user.userId).all<Omit<AttendanceEvent, 'people'>>();
  const peopleResult = await env.DB.prepare(`SELECT p.id, p.event_id AS eventId, p.person_name AS personName,
    p.company, p.note, p.is_important AS isImportant,
    e.meeting_date AS meetingDate, e.meeting_name AS meetingName, e.venue
    FROM attendance_people p JOIN attendance_events e ON e.id = p.event_id
    WHERE p.owner_id = ? ORDER BY e.meeting_date DESC, p.sort_order ASC`)
    .bind(user.userId).all<Omit<AttendancePerson, 'isImportant'> & { isImportant: number }>();
  const people = peopleResult.results.map((person) => ({ ...person, isImportant: Boolean(person.isImportant) }));
  const events = eventsResult.results.map((event) => ({ ...event, people: people.filter((person) => person.eventId === event.id) }));
  return { events, importantPeople: people.filter((person) => person.isImportant) };
}

export async function createAttendanceEvent(user: SessionUser, input: {
  meetingDate: string;
  meetingName: string;
  venue: string;
  ocrText: string;
  people: Array<{ personName: string; company: string; note: string; isImportant: boolean }>;
}) {
  await upsertMember(user);
  const eventId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const queries = [
    env.DB.prepare(`INSERT INTO attendance_events
      (id, owner_id, meeting_date, meeting_name, venue, ocr_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(eventId, user.userId, input.meetingDate, input.meetingName, input.venue, input.ocrText, createdAt),
    ...input.people.map((person, index) => env.DB.prepare(`INSERT INTO attendance_people
      (id, event_id, owner_id, person_name, company, note, is_important, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), eventId, user.userId, person.personName, person.company, person.note, person.isImportant ? 1 : 0, index, createdAt)),
  ];
  await env.DB.batch(queries);
  return eventId;
}

export async function updateAttendancePerson(user: SessionUser, input: {
  id: string;
  personName: string;
  company: string;
  note: string;
  isImportant: boolean;
}) {
  await upsertMember(user);
  const result = await env.DB.prepare(`UPDATE attendance_people
    SET person_name = ?, company = ?, note = ?, is_important = ?
    WHERE id = ? AND owner_id = ?`)
    .bind(input.personName, input.company, input.note, input.isImportant ? 1 : 0, input.id, user.userId).run();
  if (!result.meta.changes) throw new Error('対象の出席者が見つかりません。');
}

function avatarUrl(memberId: string, avatarKey: string, avatarVersion: number) {
  return avatarKey ? `/api/avatar/${encodeURIComponent(memberId)}?v=${avatarVersion}` : '';
}

// 1枚目は番号なしのまま置く。以前に投稿された写真をそのまま読めるようにするため。
/** 動画の置き場。1つの案件につき1本。 */
function requestVideoKey(id: string) {
  return `request-videos/${id}`;
}

/** 保存した動画を読み出す。 */
export async function getRequestVideo(id: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT video_version AS version FROM requests WHERE id = ?').bind(id).first<{ version: number }>();
  const key = row && await requestVideoObjectKey(id, row.version);
  return key ? env.AVATARS.get(key) : null;
}

/** 動画のURL。版番号つきなので1年キャッシュできる。 */
function requestVideoUrl(id: string, version: number) {
  return version ? `/api/request-video/${encodeURIComponent(id)}?v=${version}` : '';
}

function requestImageKey(id: string, size: 'thumb' | 'full', index = 0) {
  const folder = size === 'thumb' ? 'request-thumbs' : 'request-images';
  return index === 0 ? `${folder}/${id}` : `${folder}/${id}/${index}`;
}

/** 案件の画像を返す。会員なら誰でも見られる（掲示板に出ているもの）。 */
export async function getRequestImage(id: string, size: 'thumb' | 'full', index = 0) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT image_version AS imageVersion, image_count AS imageCount FROM requests WHERE id = ?')
    .bind(id).first<{ imageVersion: number; imageCount: number }>();
  if (!row?.imageVersion || index >= Math.max(1, row.imageCount)) return null;
  const photo = (await requestPhotoKeys(id, row.imageVersion, row.imageCount))[index];
  return photo ? env.AVATARS.get(photo[size]) : null;
}

/**
 * 案件の画像。一覧用の小さい版と、詳細用の大きい版を別に持つ。
 * 一覧は1画面に何件も並ぶので、小さい版を分けておかないと読み出しが重くなる。
 * 版番号がURLに入るので、1年キャッシュしても差し替えは効く。
 */
function requestImageUrl(id: string, version: number, size: 'thumb' | 'full', index = 0) {
  if (!version) return '';
  const at = index > 0 ? `&n=${index}` : '';
  return `/api/request-image/${encodeURIComponent(id)}?v=${version}&size=${size}${at}`;
}

/**
 * 紹介のやり取りが届いたことを、相手1人にだけ知らせる。
 * 中身は本文に入れない（通知は端末の画面に出るため、他人に見えうる）。
 */
/**
 * メッセージが届いたことを、登録のメールアドレスに知らせる。
 *
 * **本文をプレビューできる。** 改行を保ったままメール本文に載せ、メールを
 * 開くだけで内容が分かるようにする。HTMLとして解釈されないようエスケープする。
 *
 * **保存したメッセージごとに送る。** 相手がまだ会話を開いていなくても、
 * 新しいメッセージを見落とさないようにする。
 *
 * 止めたい人は、メール配信設定（/settings/mail）で切る。
 *
 * 送れなくてもやり取りは残る。**失敗しても止めない。**
 */
async function sendMessageMail(recipientId: string, senderName: string, about: string, message: string) {
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) return;
  const row = await env.DB.prepare(`SELECT email, mail_on_message AS mailOn FROM members WHERE id = ?`)
    .bind(recipientId).first<{ email: string; mailOn: number }>();
  if (!row?.email || !Number(row.mailOn) || !await lineEmailNoticeAllowed(recipientId)) return;
  const safeSenderName = escapeMailHtml(senderName);
  const safeAbout = escapeMailHtml(about);
  const safeMessage = escapeMailHtml(message).replace(/\r?\n/g, '<br>');
  const line = about ? `「${safeAbout}」でのやり取りです。` : '';
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [row.email],
      subject: `${senderName}さんからメッセージが届きました`,
      html: `<div style="font-family:Arial,sans-serif;color:#15213a;line-height:1.8">`
        + `<h2 style="font-size:18px">${safeSenderName}さんからメッセージが届きました</h2>`
        + (line ? `<p>${line}</p>` : '')
        + `<div style="margin:20px 0;padding:16px 18px;border:1px solid #dbe5f3;border-radius:12px;background:#f6f9fd;color:#15213a;white-space:normal">${safeMessage}</div>`
        + `<p><a href="${serviceUrl}/?intro=1" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0f5fc4;color:#fff;text-decoration:none;font-weight:700">メッセージを開く</a></p>`
        + `<p style="color:#6b7d95;font-size:12px">このお知らせが不要なときは、<a href="${serviceUrl}/settings/mail">メール配信設定</a>から止められます。設定を開けないときは、このメールにご返信ください。</p>`
        + `</div>`,
      text: `${senderName}さんからメッセージが届きました\n\n${about ? `「${about}」でのやり取りです。\n\n` : ''}${message}\n\nメッセージを開く: ${serviceUrl}/?intro=1\nメール配信設定: ${serviceUrl}/settings/mail`,
    }),
  });
}

function escapeMailHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] || character);
}

/** メールで知らせてよいか。**既定は送る**（列の既定値が1）。 */
export async function getMailOnMessage(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT mail_on_message AS mailOn FROM members WHERE id = ?')
    .bind(memberId).first<{ mailOn: number }>();
  return Number(row?.mailOn ?? 1) === 1;
}

/** メールのお知らせを切り替える。会員が自分で止められるようにしておく。 */
export async function setMailOnMessage(memberId: string, on: boolean) {
  await ensureDatabase();
  await env.DB.prepare('UPDATE members SET mail_on_message = ? WHERE id = ?')
    .bind(on ? 1 : 0, memberId).run();
  return on;
}

/**
 * オファーが届いたことを知らせるメール。**1日の1件目だけ、その場で送る。**
 *
 * 案件へのオファーも広告へのオファーも、届いた人にとっては「新しいオファーが
 * 来た」という同じ知らせ。届いた投稿の中身は入れない（自社で請け負う＝有料の
 * オファーだと、無料プランの受け取り手にはまだ見せていない理由文を含むため。
 * メールは「来たこと」を知らせるだけにして、中身はアプリを開いて確かめてもらう）。
 *
 * 2件目以降は sendPendingOfferDigest が夜まとめて拾う。ここでは何もしない
 * （introductions.notified / ad_introductions.notified を 0 のままにしておく）。
 */
async function sendOfferMail(recipientId: string, senderName: string, title: string) {
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) return;
  const row = await env.DB.prepare('SELECT email,mail_on_offer AS mailOn FROM members WHERE id = ?')
    .bind(recipientId).first<{ email: string; mailOn: number }>();
  if (!row?.email || !row.mailOn || !await lineEmailNoticeAllowed(recipientId)) return;
  const safeSenderName = escapeMailHtml(senderName);
  const safeTitle = escapeMailHtml(title);
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [row.email],
      subject: `【${serviceName}】${senderName}さんからオファーが届きました`,
      html: `<div style="font-family:Arial,sans-serif;color:#15213a;line-height:1.8">`
        + `<h2 style="font-size:18px">${safeSenderName}さんからオファーが届きました</h2>`
        + `<p>「${safeTitle}」に届いたオファーです。同じ日にもう1件届いた場合は、まとめて夜にお知らせします。</p>`
        + `<p><a href="${serviceUrl}/" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0f5fc4;color:#fff;text-decoration:none;font-weight:700">オファーを見る</a></p>`
        + `<p style="color:#6b7d95;font-size:12px">このお知らせが不要なときは、<a href="${serviceUrl}/settings/mail">メール配信設定</a>から止められます。設定を開けないときは、このメールにご返信ください。</p>`
        + `</div>`,
      text: `${senderName}さんからオファーが届きました\n\n「${title}」に届いたオファーです。同じ日にもう1件届いた場合は、まとめて夜にお知らせします。\n\nオファーを見る: ${serviceUrl}/\nメール配信設定: ${serviceUrl}/settings/mail`,
    }),
  });
}

/**
 * その日、いちばん最初のオファーとして「すぐ知らせる」枠を確保できるか。
 *
 * **確保できた人だけが true。** members.offer_notified_day にその日の日付
 * （JST）を書き込めた場合だけ、呼び出し側がすぐメールを送ってよい。2件目
 * 以降は書き込みが起きず false になり、夜のまとめ送り（digest）に回る。
 *
 * メールの設定（mail_on_offer）を切っている人・メール送信そのものが
 * 未設定の環境では、そもそも枠を使わせない（false を返す）。使わせてしまうと
 * その人の分だけ「知らせ済み」の記録が進み、あとで設定を戻しても
 * その日はもう知らせが来なくなる。
 */
async function claimImmediateOfferSlot(recipientId: string) {
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) return false;
  const today = jstDate();
  const row = await env.DB.prepare('SELECT mail_on_offer AS mailOn, offer_notified_day AS notifiedDay FROM members WHERE id = ?')
    .bind(recipientId).first<{ mailOn: number; notifiedDay: string }>();
  if (!row || !Number(row.mailOn) || row.notifiedDay === today || !await lineEmailNoticeAllowed(recipientId)) return false;
  await env.DB.prepare('UPDATE members SET offer_notified_day = ? WHERE id = ?').bind(today, recipientId).run();
  return true;
}

/**
 * 夜（21時ごろ）に、その日の2件目以降のオファーをまとめて知らせる。
 *
 * `notified = 0` のまま残っている行を、宛先（案件の投稿者／広告の出稿者）
 * ごとに数えて1通にまとめる。**送れたかどうかに関わらず、拾った行はここで
 * 全部 notified = 1 にする。** 送れなかった回（メール設定オフ・メール未設定）
 * の分をそのまま積み上げると、次に見えるようになったときの件数が実際に
 * 届いた日と合わなくなる。
 *
 * **当日（Asia/Tokyo）より前の未送信分は、メールせず通知済みにする。**
 * 障害で何日か止まると、復旧した夜に過去分が一気に届いてしまうため。
 *
 * 呼ぶのは1日1回（app/api/admin/offer-digest、GitHub Actionsの日次実行）。
 * 何度呼んでも、その時点で残っている未通知ぶんをまとめるだけなので壊れない。
 */
export async function sendPendingOfferDigest() {
  await ensureDatabase();
  const today = jstDate();
  // created_at は UTC の ISO 文字列。日本時間の当日0時より前を過去分とする。
  const startOfTodayUtc = new Date(`${today}T00:00:00+09:00`).toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE introductions SET notified = 1 WHERE notified = 0 AND created_at < ?').bind(startOfTodayUtc),
    env.DB.prepare('UPDATE ad_introductions SET notified = 1 WHERE notified = 0 AND created_at < ?').bind(startOfTodayUtc),
  ]);

  const pending = await env.DB.prepare(`
    SELECT recipient_id AS recipientId, COUNT(*) AS pending FROM (
      SELECT r.author_id AS recipient_id FROM introductions i
        JOIN requests r ON r.id = i.request_id WHERE i.notified = 0
      UNION ALL
      SELECT a.member_id AS recipient_id FROM ad_introductions ai
        JOIN ad_slots a ON a.id = ai.ad_id WHERE ai.notified = 0
    ) GROUP BY recipient_id`).all<{ recipientId: string; pending: number }>();

  let sent = 0;
  for (const row of pending.results) {
    const member = await env.DB.prepare('SELECT email, mail_on_offer AS mailOn FROM members WHERE id = ?')
      .bind(row.recipientId).first<{ email: string; mailOn: number }>();
    if (member?.email && Number(member.mailOn) && await lineEmailNoticeAllowed(row.recipientId)) {
      await sendOfferDigestMail(member.email, Number(row.pending)).catch(() => undefined);
      sent += 1;
    }
    await env.DB.batch([
      env.DB.prepare(`UPDATE introductions SET notified = 1
        WHERE notified = 0 AND request_id IN (SELECT id FROM requests WHERE author_id = ?)`).bind(row.recipientId),
      env.DB.prepare(`UPDATE ad_introductions SET notified = 1
        WHERE notified = 0 AND ad_id IN (SELECT id FROM ad_slots WHERE member_id = ?)`).bind(row.recipientId),
    ]);
  }
  return { recipients: pending.results.length, sent };
}

async function sendOfferDigestMail(email: string, count: number) {
  if (!env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [email],
      subject: `【${serviceName}】本日、あわせて${count}件のオファーが届いています`,
      html: `<div style="font-family:Arial,sans-serif;color:#15213a;line-height:1.8">`
        + `<h2 style="font-size:18px">本日、あわせて${count}件のオファーが届いています</h2>`
        + `<p>1件目は届いた時点でお知らせ済みです。それ以降のぶんをまとめてお伝えしています。</p>`
        + `<p><a href="${serviceUrl}/" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0f5fc4;color:#fff;text-decoration:none;font-weight:700">オファーを見る</a></p>`
        + `<p style="color:#6b7d95;font-size:12px">このお知らせが不要なときは、<a href="${serviceUrl}/settings/mail">メール配信設定</a>から止められます。設定を開けないときは、このメールにご返信ください。</p>`
        + `</div>`,
      text: `本日、あわせて${count}件のオファーが届いています\n\n1件目は届いた時点でお知らせ済みです。それ以降のぶんをまとめてお伝えしています。\n\nオファーを見る: ${serviceUrl}/\nメール配信設定: ${serviceUrl}/settings/mail`,
    }),
  });
}

/** じかのやり取りが届いたことを知らせる。案件名が無いので、そこだけ文が違う。 */
async function sendDirectMessageNotice(partnerId: string) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const rows = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_id = ?')
    .bind(partnerId).all<{ endpoint: string; p256dh: string; auth: string }>();
  await Promise.allSettled(rows.results.map(async (row) => {
    const subscription: PushSubscription = {
      endpoint: row.endpoint, expirationTime: null, keys: { p256dh: row.p256dh, auth: row.auth },
    };
    const payload = await buildPushPayload({
      data: {
        title: 'TASUKI',
        body: 'アプリを開いてご確認ください',
        url: '/',
      },
    }, subscription, { subject: 'mailto:' + (env.VAPID_SUBJECT || 'support@example.com'), publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
    const response = await fetch(subscription.endpoint, { ...payload, body: new Uint8Array(payload.body) });
    if (response.status === 404 || response.status === 410) {
      await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(row.endpoint).run();
    }
  }));
}

async function sendIntroductionMessageNotice(partnerId: string) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const rows = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE member_id = ?')
    .bind(partnerId).all<{ endpoint: string; p256dh: string; auth: string }>();
  await Promise.allSettled(rows.results.map(async (row) => {
    const subscription: PushSubscription = {
      endpoint: row.endpoint, expirationTime: null, keys: { p256dh: row.p256dh, auth: row.auth },
    };
    const payload = await buildPushPayload({
      data: {
        title: 'TASUKI',
        body: 'アプリを開いてご確認ください',
        url: '/',
        tag: 'tasuki-notification',
      },
      options: { ttl: 86400, urgency: 'normal' },
    }, subscription, {
      subject: env.VAPID_SUBJECT || 'mailto:info@give-hub.jp',
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    });
    await fetch(subscription.endpoint, { ...payload, body: new Uint8Array(payload.body) });
  }));
}

async function sendMatchingPushNotifications(authorId: string, request: { id: string; title: string; industryTags: string[] }, kind: FollowNoticeKind = 'request') {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  const subscriptions = await env.DB.prepare(`SELECT p.endpoint, p.p256dh, p.auth,
    m.notify_industries AS notifyIndustriesJson,
    EXISTS(SELECT 1 FROM follow_notices n JOIN social_follows f ON f.follower_id=n.member_id AND f.author_id=n.author_id WHERE n.member_id=m.id AND n.author_id=?1 AND n.kind=?2 AND n.subject_id=?3 AND CASE ?2 WHEN 'request' THEN m.follow_notify_requests ELSE m.follow_notify_blogs END=1) AS followed
    FROM push_subscriptions p JOIN members m ON m.id = p.member_id
    WHERE p.member_id != ?1 AND (m.membership_status='active' OR (m.membership_status='past_due' AND julianday(m.membership_period_end)>julianday('now')))
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=m.id AND b.blocked_id=?1) OR (b.blocker_id=?1 AND b.blocked_id=m.id)) AND EXISTS(SELECT 1 FROM members a WHERE a.id=?1 AND (a.membership_status='active' OR (a.membership_status='past_due' AND julianday(a.membership_period_end)>julianday('now'))))
      AND ((?2='request' AND EXISTS(SELECT 1 FROM requests r WHERE r.id=?3 AND r.author_id=?1 AND r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')))) OR (?2='blog' AND EXISTS(SELECT 1 FROM social_posts s WHERE s.id=?3 AND s.author_id=?1 AND s.status='published')))`).bind(authorId,kind,request.id).all<{ endpoint: string; p256dh: string; auth: string; notifyIndustriesJson: string; followed:number }>();
  const targets = subscriptions.results.filter((subscription) => {
    const wanted = parseStringArray(subscription.notifyIndustriesJson);
    return Boolean(subscription.followed) || (kind==='request' && request.industryTags.length > 0 && wanted.some((industry) => notifyIndustryMatches(industry, [request.title, ...request.industryTags])));
  });
  const expiredEndpoints: string[] = [];
  await Promise.allSettled(targets.map(async (target) => {
    const subscription: PushSubscription = {
      endpoint: target.endpoint,
      expirationTime: null,
      keys: { p256dh: target.p256dh, auth: target.auth },
    };
    const payload = await buildPushPayload({
      data: {
        title: 'TASUKI',
        body: 'アプリを開いてご確認ください',
        url: target.followed ? '/?tab=notifications' : '/',
        tag: 'tasuki-notification',
      },
      options: { ttl: 86400, urgency: 'normal' },
    }, subscription, {
      subject: env.VAPID_SUBJECT || 'mailto:info@give-hub.jp',
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    });
    const response = await fetch(subscription.endpoint, { ...payload, body: new Uint8Array(payload.body) });
    if (response.status === 404 || response.status === 410) expiredEndpoints.push(subscription.endpoint);
  }));
  if (expiredEndpoints.length) {
    await env.DB.batch(expiredEndpoints.map((endpoint) => env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint)));
  }
}

/**
 * おすすめに出したい業種が一致した会員に、**メールで**知らせる。
 *
 * プッシュ通知（sendMatchingPushNotifications）と別に要るのは、
 * **通知を許可していない人のほうが多い**から。iPhoneはホーム画面に
 * 追加しないとプッシュを受け取れず、そこまでやる人は多くない。
 *
 * 送り先は**1通ずつ**にする。まとめて宛先に並べると、会員どうしに
 * メールアドレスが見えてしまう。
 *
 * **上限を置く。** 一致が増えたときに1回の投稿で何百通も出ると、
 * 送信元のドメインが迷惑メール扱いになる。そこまで増えたら、
 * まとめて1日1通にするなど別の形にすること。
 */
const REQUEST_MAIL_LIMIT = 200;

async function sendMatchingRequestMails(authorId: string, request: {
  id: string; title: string; industryTags: string[]; authorName: string;
}) {
  if (!request.industryTags.length || !env.RESEND_API_KEY || !env.AUTH_FROM_EMAIL) return;
  const now = new Date().toISOString();
  const rows = await env.DB.prepare(`SELECT m.id, m.email, m.notify_industries AS notifyIndustriesJson
    FROM members m
    WHERE m.id != ?1 AND m.email != '' AND m.mail_on_request = 1
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=m.id AND b.blocked_id=?1) OR (b.blocker_id=?1 AND b.blocked_id=m.id))
      AND (m.membership_source!='line_signup' OR EXISTS(SELECT 1 FROM line_data_origins l WHERE l.member_id=m.id AND l.email_notice_consent=1))
      AND NOT EXISTS(SELECT 1 FROM line_data_origins l WHERE l.member_id=m.id AND l.email_from_line=1 AND l.email_notice_consent=0)
      AND (m.membership_status = 'active'
        OR (m.membership_status = 'past_due' AND m.membership_period_end > ?))`)
    .bind(authorId, now).all<{ id: string; email: string; notifyIndustriesJson: string }>();
  const targets = rows.results
    .filter((row) => parseStringArray(row.notifyIndustriesJson)
      .some((industry) => notifyIndustryMatches(industry, [request.title, ...request.industryTags])))
    .slice(0, REQUEST_MAIL_LIMIT);
  if (!targets.length) return;

  const safeTitle = escapeMailHtml(request.title);
  const safeAuthor = escapeMailHtml(request.authorName);
  const safeTags = escapeMailHtml(request.industryTags.join('・'));
  const link = `${serviceUrl}/?request=${encodeURIComponent(request.id)}`;
  await Promise.allSettled(targets.map(async (target) => { if (!await lineEmailNoticeAllowed(target.id)) return; return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.AUTH_FROM_EMAIL,
      to: [target.email],
      subject: `【${serviceName}】関連する案件が投稿されました：${request.title}`,
      html: `<div style="font-family:Arial,sans-serif;color:#15213a;line-height:1.8">`
        + `<h2 style="font-size:18px">おすすめに出したい業種の案件が投稿されました</h2>`
        + `<div style="margin:20px 0;padding:16px 18px;border:1px solid #dbe5f3;border-radius:12px;background:#f6f9fd">`
        + `<p style="margin:0;font-size:16px;font-weight:700">${safeTitle}</p>`
        + `<p style="margin:8px 0 0;color:#5f7088;font-size:13px">${safeAuthor}さん｜${safeTags}</p></div>`
        + `<p><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0f5fc4;color:#fff;text-decoration:none;font-weight:700">案件を見る</a></p>`
        + `<p style="color:#6b7d95;font-size:12px">心当たりのある方をご存じでしたら、ぜひ繋いでください。`
        + `このお知らせが不要なときは、<a href="${serviceUrl}/settings/mail">メール配信設定</a>から止められます。</p>`
        + `</div>`,
      text: `おすすめに出したい業種の案件が投稿されました\n\n${request.title}\n${request.authorName}さん｜${request.industryTags.join('・')}\n\n案件を見る: ${link}\nメール配信設定: ${serviceUrl}/settings/mail`,
    }),
  }); }));
}

async function sendMatchingMobileNotifications(authorId: string, request: { id: string; title: string; industryTags: string[] }, kind: FollowNoticeKind = 'request') {
  const subscriptions = await env.DB.prepare(`SELECT p.token, p.member_id AS memberId, p.updated_at AS updatedAt, m.notify_industries AS notifyIndustriesJson,
    EXISTS(SELECT 1 FROM follow_notices n JOIN social_follows f ON f.follower_id=n.member_id AND f.author_id=n.author_id WHERE n.member_id=m.id AND n.author_id=?1 AND n.kind=?2 AND n.subject_id=?3 AND CASE ?2 WHEN 'request' THEN m.follow_notify_requests ELSE m.follow_notify_blogs END=1) AS followed
    FROM mobile_push_tokens p JOIN members m ON m.id = p.member_id
    WHERE p.member_id != ?1 AND (m.membership_status='active' OR (m.membership_status='past_due' AND julianday(m.membership_period_end)>julianday('now')))
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=m.id AND b.blocked_id=?1) OR (b.blocker_id=?1 AND b.blocked_id=m.id)) AND EXISTS(SELECT 1 FROM members a WHERE a.id=?1 AND (a.membership_status='active' OR (a.membership_status='past_due' AND julianday(a.membership_period_end)>julianday('now'))))
      AND ((?2='request' AND EXISTS(SELECT 1 FROM requests r WHERE r.id=?3 AND r.author_id=?1 AND r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')))) OR (?2='blog' AND EXISTS(SELECT 1 FROM social_posts s WHERE s.id=?3 AND s.author_id=?1 AND s.status='published')))`)
    .bind(authorId,kind,request.id).all<{ token: string; memberId: string; updatedAt: string; notifyIndustriesJson: string; followed:number }>();
  const targets = subscriptions.results.filter((subscription) => {
    const wanted = parseStringArray(subscription.notifyIndustriesJson);
    return Boolean(subscription.followed) || (kind==='request' && request.industryTags.length > 0 && wanted.some((industry) => notifyIndustryMatches(industry, [request.title, ...request.industryTags])));
  });
  if (!targets.length) return;
  // Expoは1リクエスト100件まで。失敗したバッチで残りの会員への通知を止めない。
  const invalidTokens: typeof targets = [];
  let failedBatches = 0;
  for (let offset = 0; offset < targets.length; offset += 100) {
    const batch = targets.slice(offset, offset + 100);
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify(batch.map(({ token, followed }) => ({
          to: token, sound: 'default', title: 'TASUKI', body: 'アプリを開いてご確認ください', ...(followed ? {data:{kind:'follow-notice'}} : {}),
        }))),
      });
      if (!response.ok) { failedBatches++; continue; }
      const payload = await response.json().catch(() => null) as { data?: Array<{ status?: string; details?: { error?: string } }> } | null;
      if (!Array.isArray(payload?.data) || payload.data.length !== batch.length) { failedBatches++; continue; }
      invalidTokens.push(...batch.filter((_, index) => payload.data?.[index]?.details?.error === 'DeviceNotRegistered'));
    } catch { failedBatches++; }
  }
  if (invalidTokens.length) {
    // D1のバッチも細分化し、再登録されたトークンは古い応答で消さない。
    for (let offset = 0; offset < invalidTokens.length; offset += 100) {
      await env.DB.batch(invalidTokens.slice(offset, offset + 100).map(({ token, memberId, updatedAt }) => env.DB.prepare('DELETE FROM mobile_push_tokens WHERE token = ? AND member_id = ? AND updated_at = ?').bind(token, memberId, updatedAt)));
    }
  }
  if (failedBatches) console.error('TASUKI mobile notification delivery failed:', failedBatches, 'batches');
}

export { sendMatchingPushNotifications, sendMatchingMobileNotifications };

function memberIndustryLabels(json: string, primary: string): string[] {
  const selected = parseStringArray(json);
  return selected.length ? [...new Set(selected)] : splitIndustryLabels(primary);
}

function parseStringArray(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** ランクは**招待して参加した仲間の人数**で決まる。オファーの件数では上がらない。 */
function calculateRank(member: Omit<MemberStats, 'rank' | 'level' | 'nextRankAt'>, master = false, legacyInviteCount=0): MemberStats {
  // Old clients use `level` as the feature gate. Keep the wire contract while the new UI
  // reads the actual billing plan and never presents the legacy rank as a membership status.
  const legacyLevel=master?MAX_LEVEL:levelFor(legacyInviteCount);
  const level=membershipBenefitLevel(member.plan,legacyInviteCount,master);
  return { ...member, rank:rankName(legacyLevel), level, nextRankAt:rankThresholds[legacyLevel]??member.inviteCount };
}

// --- ランクの特典 ここから ----------------------------------------------------
// 何が使えるかは app/rank-perks.ts が決める。ここは書き込みと、その前の確認だけ。
// **画面は隠すだけ。実際に止めるのはここ。**

/** 募集の期限を延ばす。1件につき1回まで。GOLD以上の特典。 */
export async function extendRequest(memberId: string, requestId: string) {
  await ensureDatabase();
  const level = await getMemberBenefitLevel(memberId);
  if (!canExtendRequest(level)) throw new Error('募集の延長は有料会員特典です。');

  const row = await env.DB.prepare('SELECT deadline, extended_at AS extendedAt FROM requests WHERE id = ? AND author_id = ?')
    .bind(requestId, memberId).first<{ deadline: string; extendedAt: string }>();
  if (!row) throw new Error('この案件は延長できません。');
  if (row.extendedAt) throw new Error('この案件は、すでに1回延長しています。');
  if (isUnlimitedListingDeadline(row.deadline)) {
    throw new Error('この案件は募集期限がないので、延長は不要です。');
  }

  // 期限切れのものは今日から、まだ先のものはその期限から延ばす。
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(`${row.deadline < today ? today : row.deadline}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() + EXTEND_DAYS);
  const deadline = from.toISOString().slice(0, 10);

  await env.DB.prepare("UPDATE requests SET deadline = ?, status = 'open', extended_at = ? WHERE id = ?")
    .bind(deadline, new Date().toISOString(), requestId).run();
  return deadline;
}

/** おすすめに出したい業種を、いくつまで選べるか。ランクで増える。 */
export async function notifyIndustryCap(memberId: string) {
  const level = await getMemberBenefitLevel(memberId);
  return notifyIndustryLimit(level);
}
// --- ランクの特典 ここまで ----------------------------------------------------

// --- トップバナーの出稿枠 ここから ---------------------------------------------
// ランク上位の会員だけが買える掲載枠。開始日と期間（既定は最大30日）を選び、
// 同じ日に出せるのは AD_CONCURRENT_SLOTS 本まで。早い者勝ちで押さえる。
// 紹介を積んでランクを上げると、先の日付まで予約でき、期間も延ばせる。
//
// 金額はここに置かない（アプリ内に価格を出せないため）。決済は app/api/ads/ が
// 扱い、ここは枠の押さえ方と読み出しだけを持つ。

export type AdSlot = {
  id: string;
  /** 掲載の初日（YYYY-MM-DD）。 */
  startDate: string;
  /** 掲載の最終日（YYYY-MM-DD）。この日いっぱいまで出る。 */
  endDate: string;
  title: string;
  description: string;
  linkUrl: string;
  imageUrl: string;
  status: string;
  /** 出している場所。'banner'（画面上部）か 'list'（仕事の掲示板の上位）。 */
  placement: string;
  /**
   * 狙う大分類。空なら業種を問わず出る。
   *
   * **効き方が枠によって違う。**
   * - `list`（掲示板の上位）… 絞り込み。その業種の会員にだけ出る。
   * - `banner`（画面上部）… 並べ替えだけ。**誰に出るかは変えない**。その業種の
   *   会員の画面で先のほうへ回るだけで、全員に出るという約束は変わらない。
   *
   * 当てる相手は**会員が登録している業種**（`primary_industry` と
   * `notify_industries`）で決める。画面でタップしている絞り込みではない。
   * 絞り込みはほとんどの人が触らないので、そちらで当てると出稿した広告が
   * ほぼ誰にも出なくなる（実際そうなっていた）。
   */
  industry: string;
  memberName: string;
  memberCompany: string;
  /** 出した人。広告からその人のプロフィールへ行くために使う。 */
  memberId: string;
  /** 見ている本人が出した広告かどうか。自分の広告にはオファーできない。 */
  mine: boolean;
  /** 見た人の合計。同じ会員は1日1回までしか数えない。 */
  viewCount: number;
  clickCount: number;
};

/** 1日の掲載と、その日の表示・クリック。アナリティクスの元になる。 */
export type AdDay = { date: string; views: number; clicks: number };

function adImageKey(id: string) {
  return `ad-images/${id}`;
}

function adImageUrl(id: string, version: number) {
  return version ? `/api/ad-image/${encodeURIComponent(id)}?v=${version}` : '';
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** 日付をずらす。YYYY-MM-DD のまま扱う。 */
export function shiftDate(date: string, days: number) {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** 決済されないまま押さえられている枠を解放する。呼ばれるたびに掃除する。 */
async function releaseStaleAdReservations() {
  const limit = new Date(Date.now() - AD_RESERVATION_MINUTES * 60000).toISOString();
  // **券を先に戻してから枠を消す。** 順番が逆だと、どの枠のぶんだったのかが
  // 分からなくなり、取り置いたままの券が残る。
  const stale = await env.DB.prepare("SELECT id FROM ad_slots WHERE status = 'reserved' AND created_at < ?")
    .bind(limit).all<{ id: string }>();
  for (const slot of stale.results) {
    await env.DB.prepare(`UPDATE ad_gifts SET days_left = days_left + held_days, held_days = 0, held_ad_id = ''
      WHERE held_ad_id = ?`).bind(slot.id).run();
  }
  await env.DB.prepare("DELETE FROM ad_slots WHERE status = 'reserved' AND created_at < ?").bind(limit).run();
}

/**
 * その期間に重なっている枠を、日付だけ読み出す。
 * 日ごとに数えると問い合わせが増えるので、重なるものを1回で取ってJS側で数える。
 */
async function overlappingSlots(from: string, to: string, placement: string) {
  // 延長の支払い待ちも枠を使う。払う前にほかの人が同じ日を取ると、延長が成立しない。
  const rows = await env.DB.prepare(`SELECT start_date AS startDate,
      CASE WHEN pending_end_date > end_date THEN pending_end_date ELSE end_date END AS endDate
    FROM ad_slots
    WHERE status IN ('reserved', 'active') AND deleted_at = '' AND placement = ? AND start_date <= ?
      AND (CASE WHEN pending_end_date > end_date THEN pending_end_date ELSE end_date END) >= ?`)
    .bind(placement, to, from).all<{ startDate: string; endDate: string }>();
  return rows.results;
}

/** 支払い待ちの延長を解放する。放置すると空きが戻らない。 */
async function releaseStaleAdExtends() {
  const limit = new Date(Date.now() - AD_RESERVATION_MINUTES * 60000).toISOString();
  await env.DB.prepare(`UPDATE ad_slots SET pending_end_date = '', pending_extend_at = '', pending_amount_yen = 0
    WHERE pending_end_date <> '' AND pending_extend_at <> '' AND pending_extend_at < ?`).bind(limit).run();
}

/** 新規申し込みと同じく、開始できる最終日より先の掲載終わりまで見る。 */
function adExtendHorizon() {
  return shiftDate(today(), AD_DAYS_AHEAD_ALL + AD_MAX_DAYS_ALL - 2);
}

function inclusiveDayCount(from: string, to: string) {
  if (!from || !to || to < from) return 0;
  let count = 0;
  for (let date = from; date <= to; date = shiftDate(date, 1)) count += 1;
  return count;
}

/** 日ごとの空き枠。0なら満枠。 */
function remainingByDay(slots: { startDate: string; endDate: string }[], from: string, days: number, limit: number) {
  const used = new Map<string, number>();
  for (const slot of slots) {
    for (let date = slot.startDate; date <= slot.endDate; date = shiftDate(date, 1)) {
      used.set(date, (used.get(date) ?? 0) + 1);
    }
  }
  const calendar: { date: string; remaining: number }[] = [];
  for (let index = 0; index < days; index += 1) {
    const date = shiftDate(from, index);
    calendar.push({ date, remaining: Math.max(0, limit - (used.get(date) ?? 0)) });
  }
  return calendar;
}

/**
 * 申し込める日をカレンダーで返す。今日から daysAhead 日ぶん。
 * 先まで見えるようにしているのは、催しや繁忙期に合わせて先に押さえたい人がいるため。
 */
export async function adCalendar(daysAhead: number, placement: string = DEFAULT_PLACEMENT) {
  await ensureDatabase();
  await releaseStaleAdReservations();
  await releaseStaleAdExtends();
  const from = today();
  const to = shiftDate(from, daysAhead - 1);
  return remainingByDay(await overlappingSlots(from, to, placement), from, daysAhead, placementSlots(placement));
}

/**
 * 枠を1つ押さえる。決済が終わるまでは reserved で、放置すると自動で解放される。
 * 期間のどこか1日でも満枠なら断る。早い者勝ちなので、押さえた順に確定する。
 */
export async function reserveAdSlot(memberId: string, startDate: string, days: number, content: AdContent, placement: string = DEFAULT_PLACEMENT, industry = '', amountYen = 0, giftDays = 0) {
  await ensureDatabase();
  await releaseStaleAdReservations();
  await releaseStaleAdExtends();
  const endDate = shiftDate(startDate, days - 1);

  const limit = placementSlots(placement);
  const full = remainingByDay(await overlappingSlots(startDate, endDate, placement), startDate, days, limit).find((day) => day.remaining <= 0);
  if (full) throw new Error(`${formatDay(full.date)}は満枠です。ほかの期間をお選びください。`);

  const id = crypto.randomUUID();
  // 中身は押さえるのと同時に入れる。申し込みと入稿を1つの画面にまとめたため、
  // 支払いのあとに「まだ何も出ていない枠」ができない。
  const imageVersion = content.image ? await putAdImage(id, memberId, content.image) : 0;
  await env.DB.prepare(`INSERT INTO ad_slots (id, member_id, month, start_date, end_date, status, created_at,
      placement, industry, title, description, link_url, image_version, amount_yen, gift_days)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, memberId, startDate.slice(0, 7), startDate, endDate, 'reserved', new Date().toISOString(), placement, industry,
      cleanAdTitle(content.title), cleanAdDescription(content.description), cleanAdLink(content.linkUrl), imageVersion,
      Math.max(0, Math.round(amountYen)), Math.max(0, Math.round(giftDays))).run();

  // 押さえたあとにもう一度数えて、競り負けていたら取り消す。
  const lost = remainingByDay(await overlappingSlots(startDate, endDate, placement), startDate, days, limit).find((day) => day.remaining < 0);
  if (lost) {
    await env.DB.prepare('DELETE FROM ad_slots WHERE id = ?').bind(id).run();
    throw new Error(`${formatDay(lost.date)}は満枠になりました。ほかの期間をお選びください。`);
  }
  return { id, endDate };
}

function formatDay(date: string) {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

/** 決済画面を開けなかったときに、押さえた枠をすぐ返す。放置で待たせないため。 */
export async function releaseAdSlot(id: string) {
  await env.DB.prepare("DELETE FROM ad_slots WHERE id = ? AND status = 'reserved'").bind(id).run();
  // 取り置いた無料券も一緒に戻す。枠だけ返して券を握ったままにしない。
  await releaseAdGiftDays(id);
}

export async function saveAdSlotSession(id: string, sessionId: string) {
  await env.DB.prepare('UPDATE ad_slots SET stripe_session_id = ? WHERE id = ?').bind(sessionId, id).run();
}

/** 決済が済んだ枠を掲載中にする。webhookから呼ぶ。 */
export async function activateAdSlot(id: string) {
  await ensureDatabase();
  await env.DB.prepare("UPDATE ad_slots SET status = 'active' WHERE id = ? AND status = 'reserved'").bind(id).run();
}

const adSelect = `SELECT a.id, a.start_date AS startDate, a.end_date AS endDate, a.title, a.description,
    a.link_url AS linkUrl, a.image_version AS imageVersion,
    a.status, a.placement, a.industry, a.view_count AS viewCount, a.click_count AS clickCount,
    m.display_name AS memberName, m.company AS memberCompany, a.member_id AS memberId
  FROM ad_slots a JOIN members m ON m.id = a.member_id`;

type AdRow = Omit<AdSlot, 'imageUrl' | 'mine'> & { imageVersion: number };
const toAdSlot = (viewerId: string) => ({ imageVersion, ...ad }: AdRow): AdSlot =>
  ({ ...ad, mine: ad.memberId === viewerId, imageUrl: adImageUrl(ad.id, imageVersion) });

/**
 * いま出ている広告。ホームのバナーに出す。
 * 運営が止めた枠（status='stopped'）はここから外れる。docs/ad-slots-ja.md 参照。
 */
export async function listActiveAds(viewerId: string, placement?: string): Promise<AdSlot[]> {
  await ensureDatabase();
  const now = today();
  const rows = placement
    ? await env.DB.prepare(`${adSelect}
        WHERE a.start_date <= ? AND a.end_date >= ? AND a.status = 'active' AND a.title <> '' AND a.placement = ? AND a.deleted_at = ''
        ORDER BY a.created_at`).bind(now, now, placement).all<AdRow>()
    : await env.DB.prepare(`${adSelect}
        WHERE a.start_date <= ? AND a.end_date >= ? AND a.status = 'active' AND a.title <> '' AND a.deleted_at = ''
        ORDER BY a.created_at`).bind(now, now).all<AdRow>();
  return rows.results.map(toAdSlot(viewerId));
}

/**
 * その会員が持っている枠。掲載内容を入れる画面で使う。
 * 終わったものも90日ぶん返す。「いくら払って、何人に届いたか」を後から見返せるように。
 *
 * **もっと前まで遡るときは `listMemberAdHistory`。** こちらは「いま手元にある枠」を
 * 出すところなので、何年ぶんも並ぶと、直したい枠を探すのに邪魔になる。
 */
export async function listMemberAds(memberId: string): Promise<AdSlot[]> {
  await ensureDatabase();
  const rows = await env.DB.prepare(`${adSelect}
    WHERE a.member_id = ? AND a.end_date >= ? AND a.status IN ('active', 'stopped') AND a.deleted_at = ''
    ORDER BY a.start_date DESC`).bind(memberId, shiftDate(today(), -90)).all<AdRow>();
  return rows.results.map(toAdSlot(memberId));
}

/**
 * これまでに出した広告を**全部**。自分の投稿から見返すときに使う。
 *
 * 日数で切らない。掲示板への投稿が全部残るのに、広告だけ90日で
 * 消えるのは筋が通らない。どちらも「自分が出したもの」なので揃える。
 *
 * 支払いの済んでいない枠（`reserved`）は出さない。押さえただけのものは
 * 出したことにならないし、60分で勝手に消えるので、並べると混乱する。
 */
export async function listMemberAdHistory(memberId: string): Promise<AdSlot[]> {
  await ensureDatabase();
  const rows = await env.DB.prepare(`${adSelect}
    WHERE a.member_id = ? AND a.status IN ('active', 'stopped') AND a.deleted_at = ''
    ORDER BY a.start_date DESC`).bind(memberId).all<AdRow>();
  return rows.results.map(toAdSlot(memberId));
}

/**
 * 掲載を途中で取り下げる。**戻せない。**
 *
 * 止めた枠は、その日の残り枠に戻る（空きを数える `overlappingSlots` が
 * `reserved` と `active` しか見ないため）。空いた枠はすぐ次の人が押さえられるので、
 * あとから「やっぱり戻したい」は通せない。押す前に必ず確かめさせること。
 *
 * **お金は返さない。** 返金はStripe側の判断が要るので、ここでは触らない。
 * 使った無料券も戻さない（戻したところで、その日の枠はもう無い）。
 * 数字（表示・クリック）と記録は消さない。払った分の成果は見返せるべきなので。
 */
export async function withdrawAd(memberId: string, adId: string) {
  await ensureDatabase();
  const result = await env.DB.prepare(
    "UPDATE ad_slots SET status = 'stopped' WHERE id = ? AND member_id = ? AND status = 'active' AND deleted_at = ''")
    .bind(adId, memberId).run();
  if (!result.meta.changes) throw new Error('この広告は取り下げられません。');
}

/**
 * 自分の広告を一覧から消す。**本人の枠だけ。**
 *
 * 行そのものは残す。払った記録と表示・クリックの数字は、あとから
 * 「いくらで何人に届いたか」を確かめる材料なので、消すと見返せなくなる。
 * 掲載中なら先に止めて枠を空け、deleted_at を入れて自分の一覧から外す。
 */
export async function deleteMemberAd(memberId: string, adId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(
    "SELECT id, status FROM ad_slots WHERE id = ? AND member_id = ? AND deleted_at = '' AND status IN ('active', 'stopped')")
    .bind(adId, memberId).first<{ id: string; status: string }>();
  if (!row) throw new Error('この広告は削除できません。');
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "UPDATE ad_slots SET deleted_at = ?, status = CASE WHEN status = 'active' THEN 'stopped' ELSE status END WHERE id = ? AND member_id = ? AND deleted_at = ''")
    .bind(now, adId, memberId).run();
  if (!result.meta.changes) throw new Error('この広告は削除できません。');
}

/**
 * 日ごとの成果。アナリティクスの本体。
 * 掲載の初日から今日（または最終日）までを、抜けている日も0で埋めて返す。
 */
export async function adDailyStats(memberId: string, adId: string): Promise<{ slot: AdSlot; days: AdDay[] } | null> {
  await ensureDatabase();
  const row = await env.DB.prepare(`${adSelect} WHERE a.id = ? AND a.member_id = ?`).bind(adId, memberId).first<AdRow>();
  if (!row) return null;
  const slot = toAdSlot(memberId)(row);

  const stored = await env.DB.prepare('SELECT date, views, clicks FROM ad_daily WHERE ad_id = ? ORDER BY date')
    .bind(adId).all<AdDay>();
  const byDate = new Map(stored.results.map((day) => [day.date, day]));

  const last = slot.endDate < today() ? slot.endDate : today();
  const days: AdDay[] = [];
  for (let date = slot.startDate; date <= last; date = shiftDate(date, 1)) {
    days.push(byDate.get(date) ?? { date, views: 0, clicks: 0 });
  }
  return { slot, days };
}

/** 出稿する人に入れてもらうもの。これだけ。 */
export type AdContent = {
  title: string;
  description: string;
  linkUrl: string;
  industry?: string;
  image?: { bytes: ArrayBuffer; contentType: string };
};

/**
 * 掲載内容を入れ替える。画像は端末で縮小済みのものを受け取る。
 *
 * 掲載が終わった自分の枠も直せる。履歴に残る見出しやリンクを、あとから
 * 直したいことがあるため。内容を変えても掲載は再開しない（出す一覧は
 * 終了日を見る）。停止した枠と削除した枠は直せない。他人の枠は member_id で弾く。
 */
export async function updateAdSlot(memberId: string, id: string, input: AdContent) {
  await ensureDatabase();
  const owned = await env.DB.prepare(`SELECT image_version AS imageVersion FROM ad_slots
    WHERE id = ? AND member_id = ? AND status IN ('reserved', 'active') AND deleted_at = ''`)
    .bind(id, memberId).first<{ imageVersion: number }>();
  if (!owned) throw new Error('この枠は編集できません。');

  const previousImage = input.image ? await adImageObjectKey(id, owned.imageVersion) : '';
  const immutable = Boolean(input.image) && await mediaRefsInstalled();
  const key = immutable ? `ad-images/${id}/update-${crypto.randomUUID()}` : '';
  const imageVersion = input.image ? (immutable ? newMediaVersion(owned.imageVersion) : await putAdImage(id, memberId, input.image)) : owned.imageVersion;
  if (input.image && immutable) await env.AVATARS.put(key, input.image.bytes, {
    httpMetadata: { contentType: input.image.contentType }, customMetadata: { ownerId: memberId, adSlotId: id },
  });
  const updateIndustry = typeof input.industry === 'string';
  const update = env.DB.prepare(`UPDATE ad_slots SET title = ?, description = ?, link_url = ?${updateIndustry ? ', industry = ?' : ''}${input.image ? ', image_version = ?' : ''}
     WHERE id = ? AND member_id = ? AND status IN ('reserved', 'active') AND deleted_at = ''
      ${immutable ? ' AND image_version = ?' : ''}`)
    .bind(cleanAdTitle(input.title), cleanAdDescription(input.description), cleanAdLink(input.linkUrl),
      ...(updateIndustry ? [input.industry] : []),
      ...(input.image ? [imageVersion] : []), id, memberId, ...(immutable ? [owned.imageVersion] : []));
  const [result] = immutable ? await env.DB.batch([update, refWrite(id, 'ad-image', imageVersion, key)]) : [await update.run()];
  if (!result.meta.changes) {
    await removeMediaObjects([key]);
    throw new Error('広告が別の画面で変更されました。開き直してお試しください。');
  }
  if (immutable) await removeMediaObjects([previousImage]);
}

/** バナーの画像を置く。版番号を返す（URLに入れて1年キャッシュするため）。 */
async function putAdImage(id: string, memberId: string, image: { bytes: ArrayBuffer; contentType: string }) {
  const version = Date.now();
  await env.AVATARS.put(adImageKey(id), image.bytes, {
    httpMetadata: { contentType: image.contentType },
    customMetadata: { ownerId: memberId, adSlotId: id },
  });
  return version;
}

function cleanAdTitle(value: string) {
  return value.trim().slice(0, AD_TITLE_MAX);
}

function cleanAdDescription(value: string) {
  return value.trim().slice(0, AD_DESCRIPTION_MAX);
}

export async function getAdImage(id: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT image_version AS imageVersion FROM ad_slots WHERE id = ?')
    .bind(id).first<{ imageVersion: number }>();
  if (!row?.imageVersion) return null;
  const key = await adImageObjectKey(id, row.imageVersion);
  return key ? env.AVATARS.get(key) : null;
}

/**
 * 見られた回数を数える。合計と、その日ぶんの両方に足す。
 * 間引きは端末側でやる（同じ会員・同じ広告は1日1回まで）。掲示板を開くたびに
 * D1へ書くと書き込み回数が読めなくなるため。
 */
export async function recordAdViews(ids: string[]) {
  if (!ids.length) return;
  await ensureDatabase();
  await countAdEvents(ids, 'views');
}

/** 押された回数を数える。クリックはもともと少ないので、その場で書く。 */
export async function recordAdClick(id: string) {
  await ensureDatabase();
  await countAdEvents([id], 'clicks');
}

/** 合計（ad_slots）と日ごと（ad_daily）を、1往復でまとめて足す。 */
async function countAdEvents(ids: string[], kind: 'views' | 'clicks') {
  const now = today();
  const totalColumn = kind === 'views' ? 'view_count' : 'click_count';
  const statements = ids.flatMap((id) => [
    env.DB.prepare(`UPDATE ad_slots SET ${totalColumn} = ${totalColumn} + 1
      WHERE id = ? AND status = 'active' AND start_date <= ? AND end_date >= ?`).bind(id, now, now),
    env.DB.prepare(`INSERT INTO ad_daily (ad_id, date, views, clicks) VALUES (?, ?, ?, ?)
      ON CONFLICT(ad_id, date) DO UPDATE SET ${kind} = ${kind} + 1`)
      .bind(id, now, kind === 'views' ? 1 : 0, kind === 'clicks' ? 1 : 0),
  ]);
  await env.DB.batch(statements);
}

/** ランクだけを引く。出稿枠の判定で、掲示板ぜんぶを読まないため。 */
/**
 * ほかの会員に見せるプロフィール。**メールアドレスは返さない。**
 *
 * 掲示板や広告から「この人は何をしている人か」を確かめるためのもの。
 * 連絡はオファーかFacebookから取ってもらう。メールを出すと、
 * 掲示板の外で直接届いてしまい、やり取りの記録が残らない。
 */
export type MemberProfile = {
  id: string; displayName: string; company: string; positionTitle: string; venue: string;
  businessArea: string; primaryIndustry: string; industries: string[]; facebookUrl: string; avatarUrl: string;
  /** 自社のPR。本人が書いたものをそのまま出す（運営は手を入れない）。 */
  companyPr: string;
  rank: string; level: number; introCount: number; joinedAt: string;
  followingCount: number; followerCount: number; following: boolean; postCount:number;design:ProfileDesign;
  /** その人がいま出している、募集中の案件。 */
  requests: { id: string; title: string; category: string; workIntent?: WorkIntent; deadline: string; budgetBand: string; budgetLabel: string; area: string; industryTags: string[]; thumbUrl: string }[];
};

/** 会員を探す一覧に出す1人ぶん。**連絡先は出さない**（プロフィールと同じ考え）。 */
export type MemberCard = {
  id: string; displayName: string; company: string; positionTitle: string;
  businessArea: string; primaryIndustry: string; industries: string[]; avatarUrl: string;
  rank: string; level: number;
  /** いま出している募集中の案件の数。0でも出す（探せることが値打ちなので）。 */
  openRequests: number;
  mine: boolean;
};

// 会員同士がプロフィールを見つけられる現行の会員検索と、おすすめで共用する。
const memberDirectoryVisibility = ["m.membership_status != 'canceled'", "m.display_name != ''"];
const memberDirectorySampleFilter = ["m.email NOT LIKE '%@example.jp'", "m.email NOT LIKE '%@example.com'"];

/**
 * 会員を探す。
 *
 * **業種と都道府県で絞れることが要**。「東京で内装をやっている人」を
 * 探せないと、掲示板に出ていない相手には一生たどり着けない。
 *
 * 利用を止めた人は出さない（プロフィールを開けないので、出すと行き止まりになる）。
 * 顔写真は任意なので、未登録の会員も名前と会社で探せる。
 */
export async function searchMembers(viewerId: string, filter: { keyword?: string; industry?: string; prefecture?: string } = {}): Promise<MemberCard[]> {
  await ensureDatabase();
  const today = new Date().toISOString().slice(0, 10);
  const keyword = (filter.keyword ?? '').trim();
  const where: string[] = [...memberDirectoryVisibility];
  const binds: string[] = [];
  if (!import.meta.env.DEV) where.push(...memberDirectorySampleFilter);
  if (filter.prefecture) { where.push('m.business_area = ?'); binds.push(filter.prefecture); }

  // 表記ゆれは SQL の LIKE では拾えない。候補を読んでから、案件検索と同じ判定にかける。
  // メールでは探させない。**会員どうしの画面なので、連絡先は伏せたまま。**
  const rows = await env.DB.prepare(`SELECT m.id, m.display_name AS displayName, m.name_kana AS nameKana, m.company,
    m.company_kana AS companyKana, m.position_title AS positionTitle, m.venue, m.business_area AS businessArea,
    m.primary_industry AS primaryIndustry, m.industries_json AS industriesJson, m.notify_industries AS notifyIndustriesJson,
    m.company_pr AS companyPr, m.recommendation_keywords AS recommendationKeywords,
    m.avatar_key AS avatarKey, m.avatar_version AS avatarVersion, m.email,
    (SELECT COUNT(*) FROM members inv WHERE inv.invited_by = m.id AND julianday(inv.created_at)<=julianday(?)) AS inviteCount,
    (SELECT COUNT(*) FROM requests r WHERE r.author_id = m.id AND r.status = 'open' AND r.deadline >= ?) AS openRequests
    FROM members m WHERE ${where.join(' AND ')}
    ORDER BY openRequests DESC, m.created_at DESC LIMIT ${keyword ? 5000 : 200}`)
    .bind(LEGACY_BENEFIT_CUTOFF,today, ...binds)
    .all<{ id: string; displayName: string; nameKana: string; company: string; companyKana: string; positionTitle: string;
      venue: string; businessArea: string; primaryIndustry: string; industriesJson: string; notifyIndustriesJson: string;
      companyPr: string; recommendationKeywords: string; avatarKey: string; avatarVersion: number;
      email: string; inviteCount: number; openRequests: number }>();

  // 業種は「自分の業種」と「おすすめに出したい業種」の両方を見る。片方だけだと、
  // 大分類で探した人に細かい業種の人が当たらない。
  const industry = (filter.industry ?? '').trim();
  const blockedIds = await (await import('./moderation')).blockedMemberIds(viewerId);
  const matched = rows.results
    .filter((row) => !blockedIds.has(row.id))
    .filter((row) => !industry || matchesIndustry([...memberIndustryLabels(row.industriesJson, row.primaryIndustry), ...parseStringArray(row.notifyIndustriesJson)], industry))
    .map((row) => ({
      row,
      score: keyword ? scoreMemberKeyword({
        displayName: row.displayName, nameKana: row.nameKana, company: row.company, companyKana: row.companyKana,
        positionTitle: row.positionTitle, businessArea: row.businessArea, primaryIndustry: row.primaryIndustry,
        industries: memberIndustryLabels(row.industriesJson, row.primaryIndustry),
        notifyIndustries: parseStringArray(row.notifyIndustriesJson),
        companyPr: row.companyPr, recommendationKeywords: row.recommendationKeywords,
      }, keyword) : 3,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 200);
  return matched.map(({ row }) => ({
      id: row.id, displayName: row.displayName, company: row.company, positionTitle: row.positionTitle,
      businessArea: row.businessArea, primaryIndustry: row.primaryIndustry, industries: memberIndustryLabels(row.industriesJson, row.primaryIndustry),
      avatarUrl: avatarUrl(row.id, row.avatarKey, row.avatarVersion),
      ...memberRank(row.email, Number(row.inviteCount ?? 0)),
      openRequests: Number(row.openRequests ?? 0),
      mine: row.id === viewerId,
    }));
}

export type RecommendedMember = {
  id: string; displayName: string; company: string; industries: string[]; matchedIndustry: string; avatarUrl: string;
};

export async function listRecommendedMembers(viewerId: string): Promise<{ configured: boolean; members: RecommendedMember[] }> {
  await ensureDatabase();
  // A candidate's interests are not their professional industries. Only read the viewer's preferences.
  const viewer = await env.DB.prepare('SELECT notify_industries AS preferences FROM members WHERE id = ?')
    .bind(viewerId).first<{ preferences: string }>();
  const preferences = [...new Set(parseStringArray(viewer?.preferences ?? '[]').filter((value) => value.trim() && value.length <= 40))];
  if (!preferences.length) return { configured: false, members: [] };

  const members: RecommendedMember[] = [];
  type Candidate = { id: string; displayName: string; company: string; industriesJson: string; primaryIndustry: string; avatarKey: string; avatarVersion: number };
  // The shared directory predicate is required, plus active/contactable membership and activation.
  // Authorization for profile details remains in the existing member API.
  const candidateWhere = [
    ...memberDirectoryVisibility,
    ...memberDirectorySampleFilter,
    "m.membership_status = 'active'",
    "trim(m.activated_at) != ''",
    "trim(m.display_name) != ''",
    "trim(m.company) != ''",
    "m.id NOT LIKE 'sample-%'",
    "m.id != 'local_seedy'",
    "m.id != ?",
    "m.id > ?",
    "(m.industries_json != '[]' OR m.primary_industry != '')",
  ].join(' AND ');
  const pageSize = 128;
  const limit = 12;
  let cursor = '';
  while (members.length < limit) {
    // Apply matching before the result limit, not just to the first directory page.
    const { results } = await env.DB.prepare(`SELECT m.id, m.display_name AS displayName, m.company,
      m.industries_json AS industriesJson, m.primary_industry AS primaryIndustry,
      m.avatar_key AS avatarKey, m.avatar_version AS avatarVersion
      FROM members m WHERE ${candidateWhere} ORDER BY m.id LIMIT ?`)
      .bind(viewerId, cursor, pageSize).all<Candidate>();
    for (const row of results) {
      const industries = memberIndustryLabels(row.industriesJson, row.primaryIndustry);
      const matchedIndustry = preferences.find((preference) => notifyIndustryMatches(preference, industries));
      if (!matchedIndustry) continue;
      if (await (await import('./moderation')).membersAreBlocked(viewerId, row.id)) continue;
      members.push({ id: row.id, displayName: row.displayName, company: row.company, industries, matchedIndustry, avatarUrl: avatarUrl(row.id, row.avatarKey, Number(row.avatarVersion ?? 0)) });
      if (members.length === limit) break;
    }
    if (results.length < pageSize) break;
    cursor = results[results.length - 1]!.id;
  }
  return { configured: true, members };
}

export async function getMemberProfile(memberId: string, viewerId = ''): Promise<MemberProfile | null> {
  await ensureDatabase();
  if (viewerId && await (await import('./moderation')).membersAreBlocked(viewerId, memberId)) return null;
  const row = await env.DB.prepare(`SELECT id, display_name AS displayName, company,
    position_title AS positionTitle, venue, business_area AS businessArea,
    primary_industry AS primaryIndustry, industries_json AS industriesJson, facebook_url AS facebookUrl, company_pr AS companyPr,
    avatar_key AS avatarKey, avatar_version AS avatarVersion,
    intro_count AS introCount, created_at AS createdAt, membership_status AS status, membership_period_end AS periodEnd
    FROM members WHERE id = ?`)
    .bind(memberId).first<{ id: string; displayName: string; company: string; positionTitle: string; venue: string;
      businessArea: string; primaryIndustry: string; industriesJson: string; facebookUrl: string; companyPr: string; avatarKey: string; avatarVersion: number;
      introCount: number; createdAt: string; status: MembershipStatus; periodEnd:string }>();
  // 利用を止めた人のページは出さない。掲示板から消えた人が、
  // 広告のリンクからだけ見えてしまうのを防ぐ。
  if (!row || !(row.status==='active'||(row.status==='past_due'&&Date.parse(row.periodEnd)>Date.now()))) return null;

  const today = new Date().toISOString().slice(0, 10);
  const requests = await env.DB.prepare(`SELECT id, title, category, work_intent AS workIntent, deadline,
    budget_band AS budgetBand, budget_label AS budgetLabel, area,
    industry_tags AS industryTagsJson, image_version AS imageVersion
    FROM requests WHERE author_id = ? AND status = 'open' AND (deadline='' OR deadline >= ?)
    ORDER BY created_at DESC LIMIT 20`).bind(memberId, today)
    .all<{ id: string; title: string; category: string; workIntent: WorkIntent; deadline: string; budgetBand: string; budgetLabel: string; area: string; industryTagsJson: string; imageVersion: number }>();

  const { rank, level } = await getMemberRank(memberId);
  const [design, blogCount,requestCount]=await Promise.all([getProfileDesign(memberId),env.DB.prepare("SELECT COUNT(*) AS n FROM social_posts WHERE author_id=? AND status='published'").bind(memberId).first<{n:number}>(),env.DB.prepare("SELECT COUNT(*) AS n FROM requests WHERE author_id=? AND status='open' AND (deadline='' OR deadline>=?)").bind(memberId,today).first<{n:number}>()]);
  // 数だけを返し、ブロック中・利用停止中の会員は数えない。
  const counts=await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM social_follows f JOIN members m ON m.id=f.author_id WHERE f.follower_id=?1 AND (m.membership_status='active' OR (m.membership_status='past_due' AND julianday(m.membership_period_end)>julianday('now'))) AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id IN (?1,?2) AND b.blocked_id=m.id) OR (b.blocker_id=m.id AND b.blocked_id IN (?1,?2)))) AS followingCount,
    (SELECT COUNT(*) FROM social_follows f JOIN members m ON m.id=f.follower_id WHERE f.author_id=?1 AND (m.membership_status='active' OR (m.membership_status='past_due' AND julianday(m.membership_period_end)>julianday('now'))) AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id IN (?1,?2) AND b.blocked_id=m.id) OR (b.blocker_id=m.id AND b.blocked_id IN (?1,?2)))) AS followerCount,
    EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=?2 AND f.author_id=?1) AS following`).bind(memberId,viewerId).first<{followingCount:number;followerCount:number;following:number}>();
  return {
    id: row.id, displayName: row.displayName, company: row.company, positionTitle: row.positionTitle,
    venue: row.venue, businessArea: row.businessArea, primaryIndustry: row.primaryIndustry, industries: memberIndustryLabels(row.industriesJson, row.primaryIndustry),
    facebookUrl: row.facebookUrl, companyPr: row.companyPr ?? '',
    avatarUrl: avatarUrl(row.id, row.avatarKey, row.avatarVersion),
    rank, level, introCount: Number(row.introCount ?? 0), joinedAt: row.createdAt.slice(0, 10),
    followingCount:counts?.followingCount??0,followerCount:counts?.followerCount??0,following:!!counts?.following,postCount:Number(blogCount?.n??0)+Number(requestCount?.n??0),design,
    requests: requests.results.map(({ industryTagsJson, imageVersion, ...request }) => ({
      ...request, industryTags: parseStringArray(industryTagsJson), thumbUrl: requestImageUrl(request.id, imageVersion, 'thumb'),
    })),
  };
}

/**
 * 招待した人数からランクを出す。**運営のアカウントは最上位で固定**
 * （app/admin-emails.ts）。一覧でも1件ずつでも、必ずここを通す。
 */
function memberRank(email: string, inviteCount: number) {
  const level = isAdminEmail(email) ? MAX_LEVEL : levelFor(inviteCount);
  return { rank: rankName(level), level };
}

export async function getMemberRank(memberId: string) {
  await ensureDatabase();
  // 数え方は getMemberStats と揃える。登録が済んだ人はそのまま数える。
  const row = await env.DB.prepare(`SELECT m.email,
    (SELECT COUNT(*) FROM members inv WHERE inv.invited_by = m.id AND julianday(inv.created_at)<=julianday(?)) AS inviteCount
    FROM members m WHERE m.id = ?`)
    .bind(LEGACY_BENEFIT_CUTOFF,memberId).first<{ email: string; inviteCount: number }>();
  return memberRank(row?.email ?? '', Number(row?.inviteCount ?? 0));
}

/** Private entitlement gate. Legacy benefits are frozen at the approved transition cutoff. */
export async function getMemberBenefitLevel(memberId:string) {
  await ensureDatabase();
  const row=await env.DB.prepare(`SELECT m.email,
    (SELECT COUNT(*) FROM members inv WHERE inv.invited_by=m.id AND julianday(inv.created_at)<=julianday(?)) AS legacyInviteCount
    FROM members m WHERE m.id=?`).bind(LEGACY_BENEFIT_CUTOFF,memberId).first<{email:string;legacyInviteCount:number}>();
  return membershipBenefitLevel(currentPlan(await getPlanState(memberId)),Number(row?.legacyInviteCount??0),isAdminEmail(row?.email??''));
}

// --- 広告のガチャ（1日1回）-----------------------------------------------------
// 引くのも、当たりを決めるのも、**必ずここ（サーバー）で行う**。
// 画面で引くと、当たるまで押し直せてしまう。

export type GachaState = {
  /** いま開いている回（無ければ空）。 */
  seasonKey: string;
  /** 今日ぶんを引いたか。 */
  drawnToday: boolean;
  /** 今日引いた結果（引いていなければ空）。 */
  prizeKey: string;
  todayDays: number;
  /** 連続で引いている日数。**回に関係なく数える。** */
  streak: number;
  /** 運営のアカウントか。何度でも回せる（見た目を確かめるため）。 */
  master: boolean;
  /** その結果が「お試し」か。運営の2回目以降は記録も券も増えない。 */
  practice: boolean;
  /** 今月もらった日数。上限はここで見る。 */
  monthDays: number;
  /** いま使える無料券の合計日数。 */
  giftDays: number;
  /** 手持ちの券のうち、いちばん早い期限。無ければ空。 */
  giftExpiresOn: string;
};

/** 運営のアカウントか。ガチャを何度でも回せる人。 */
async function isMasterMember(memberId: string) {
  const row = await env.DB.prepare('SELECT email FROM members WHERE id = ?')
    .bind(memberId).first<{ email: string }>();
  return isPlanOverridden(row?.email ?? '');
}

export async function getGachaState(memberId: string): Promise<GachaState> {
  await ensureDatabase();
  const season = gachaSeason();
  const today = jstDate();
  // 連続日数は**回に関係なく**数える。クリスマスから正月へ変わっただけで
  // 連続が切れると、続けている人ほど損をする。
  const rows = await env.DB.prepare(`SELECT day, prize_key AS prizeKey, days FROM gacha_days
    WHERE member_id = ? ORDER BY day DESC LIMIT 90`)
    .bind(memberId).all<{ day: string; prizeKey: string; days: number }>();
  const list = rows.results;
  const todayRow = list.find((row) => row.day === today);

  // 今日ぶんがまだなら、昨日から数える（引く前に0に戻さない）。
  let cursor = todayRow ? today : previousDay(today);
  let streak = 0;
  const seen = new Set(list.map((row) => row.day));
  while (seen.has(cursor)) { streak += 1; cursor = previousDay(cursor); }

  const month = jstMonth();
  return {
    seasonKey: season?.key ?? '',
    drawnToday: Boolean(todayRow),
    prizeKey: todayRow?.prizeKey ?? '',
    todayDays: Number(todayRow?.days ?? 0),
    streak,
    master: await isMasterMember(memberId),
    practice: false,
    monthDays: list.filter((row) => row.day.startsWith(month)).reduce((sum, row) => sum + Number(row.days), 0),
    giftDays: await availableAdGiftDays(memberId),
    giftExpiresOn: await nextGiftExpiry(memberId),
  };
}

/** 手持ちの券のうち、いちばん早い期限。無ければ空。 */
export async function nextGiftExpiry(memberId: string) {
  const row = await env.DB.prepare(`SELECT MIN(expires_on) AS expiresOn FROM ad_gifts
    WHERE member_id = ? AND days_left > 0 AND (expires_on = '' OR expires_on >= ?)`)
    .bind(memberId, jstDate()).first<{ expiresOn: string | null }>();
  return row?.expiresOn ?? '';
}

/**
 * 今日ぶんを1回だけ引く。
 *
 * **書き込みは INSERT OR IGNORE で行い、そのあと読み直した行を正とする。**
 * 連打や通信のやり直しで2回届いても、勝つのは先に入った1行だけになる。
 * 「引いたか」を先に SELECT で調べてから INSERT すると、その隙間に2回目が入る。
 */
export async function drawGacha(memberId: string): Promise<GachaState> {
  await ensureDatabase();
  const season = gachaSeason();
  if (!season) return getGachaState(memberId);

  const today = jstDate();
  const already = await env.DB.prepare('SELECT 1 FROM gacha_days WHERE member_id = ? AND day = ?')
    .bind(memberId, today).first();
  if (already) {
    // **運営のアカウントは何度でも回せる。** 見た目や当たりの出かたを
    // 確かめるためのもので、2回目以降は「お試し」。記録も券も増やさない。
    // 増やすと、運営が回した数だけ配った枠の数字が膨らんで、
    // 何日配ったかが分からなくなる。
    if (await isMasterMember(memberId)) {
      const prize = drawPrize(season.prizes);
      const state = await getGachaState(memberId);
      return { ...state, prizeKey: prize.key, todayDays: prize.days, practice: true };
    }
    return getGachaState(memberId);
  }

  // **上限は「その月」で2つ。** 1人ぶんと、全員ぶん。どちらかに届いていたら
  // 券は出さない（引くことはできて、結果だけが出る）。
  // 通算で上限を置くと、一度届いた人はそのあとずっと何ももらえなくなり、
  // 毎日引く意味が消える。毎月1日に戻る。
  const month = `${jstMonth()}%`;
  const mine = await env.DB.prepare("SELECT COALESCE(SUM(days), 0) AS days FROM gacha_days WHERE member_id = ? AND day LIKE ?")
    .bind(memberId, month).first<{ days: number }>();
  const all = await env.DB.prepare("SELECT COALESCE(SUM(days), 0) AS days FROM gacha_days WHERE day LIKE ?")
    .bind(month).first<{ days: number }>();
  const myLeft = Math.max(0, adGacha.memberCapDaysPerMonth - Number(mine?.days ?? 0));
  const allLeft = Math.max(0, adGacha.capDaysPerMonth - Number(all?.days ?? 0));
  const left = Math.min(myLeft, allLeft);

  let prize = drawPrize(season.prizes);
  // 当たったが、上限までの残りで足りない。**減らして渡さない。**
  // 「3日分」と出しておいて1日しか入らないほうが、はずれよりも裏切りになる。
  if (prize.days > left) prize = consolationPrize(season);

  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT OR IGNORE INTO gacha_days (member_id, day, campaign_key, season, prize_key, days, drawn_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(memberId, today, adGacha.key, season.key, prize.key, prize.days, now).run();

  // 入ったのが自分の行かどうかを読み直して確かめる。負けていたら券は出さない。
  const saved = await env.DB.prepare('SELECT prize_key AS prizeKey FROM gacha_days WHERE member_id = ? AND day = ?')
    .bind(memberId, today).first<{ prizeKey: string }>();
  if (saved?.prizeKey === prize.key && prize.days > 0) {
    await env.DB.prepare(`INSERT INTO ad_gifts (id, member_id, source, days, days_left, expires_on, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), memberId, `gacha:${adGacha.key}`, prize.days, prize.days, giftExpiryFrom(today), now).run();
  }
  return getGachaState(memberId);
}

/** いま使える無料券の合計日数。期限切れと使い切ったものは数えない。 */
export async function availableAdGiftDays(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT COALESCE(SUM(days_left), 0) AS days FROM ad_gifts
    WHERE member_id = ? AND days_left > 0 AND (expires_on = '' OR expires_on >= ?)`)
    .bind(memberId, jstDate()).first<{ days: number }>();
  return Number(row?.days ?? 0);
}

/**
 * 無料券を**取り置く**。古いものから、期限が近いものを先に使う。取れた日数を返す。
 *
 * 枠と同じ扱いにしてある。申し込んだ時点で減らし、
 *
 * - 支払いが済んだら `commitAdGiftDays` で使用済みにする
 * - やめた・止まったら `releaseAdGiftDays` で戻す
 *
 * **先に減らすのは、二重に使われないため。** 減らさずに決済画面へ送ると、
 * その間に同じ券で別の広告を申し込めてしまう。
 */
export async function holdAdGiftDays(memberId: string, days: number, adId: string) {
  await ensureDatabase();
  if (days <= 0) return 0;
  // 期限の近いものから使う。あとから当たった券のほうが長く持てるので、
  // 古いほうを残すと、使わないまま切れる券が出る。
  const rows = await env.DB.prepare(`SELECT id, days_left AS daysLeft FROM ad_gifts
    WHERE member_id = ? AND days_left > 0 AND (expires_on = '' OR expires_on >= ?)
    ORDER BY CASE WHEN expires_on = '' THEN 1 ELSE 0 END, expires_on, created_at`)
    .bind(memberId, jstDate()).all<{ id: string; daysLeft: number }>();
  let rest = days;
  for (const gift of rows.results) {
    if (rest <= 0) break;
    const take = Math.min(rest, Number(gift.daysLeft));
    await env.DB.prepare(`UPDATE ad_gifts SET days_left = days_left - ?,
        held_days = held_days + ?, held_ad_id = ? WHERE id = ?`)
      .bind(take, take, adId, gift.id).run();
    rest -= take;
  }
  return days - rest;
}

/** 取り置いた券を使用済みにする。**支払いが済んだあとだけ呼ぶ。** */
export async function commitAdGiftDays(adId: string) {
  await ensureDatabase();
  await env.DB.prepare(`UPDATE ad_gifts SET used_ad_id = held_ad_id, held_days = 0, held_ad_id = ''
    WHERE held_ad_id = ?`).bind(adId).run();
}

/** 取り置いた券を戻す。申し込みをやめた・決済画面を開けなかったときに呼ぶ。 */
export async function releaseAdGiftDays(adId: string) {
  await ensureDatabase();
  if (!adId) return;
  await env.DB.prepare(`UPDATE ad_gifts SET days_left = days_left + held_days, held_days = 0, held_ad_id = ''
    WHERE held_ad_id = ?`).bind(adId).run();
}

/**
 * その月に、自分から新しく話しかけた人数。
 *
 * **「1本目を書いたのが自分」の相手だけ**を数える。話しかけられて返しただけの
 * 相手を数えると、返事をするほど上限が減ることになり、返しづらくなる。
 * 区切りは日本時間の月（`monthStartUtc`）。毎月1日に戻る。
 */
export async function countNewChatsThisMonth(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM (
      SELECT pair_key, sender_id AS firstSender, MIN(created_at) AS firstAt
      FROM direct_messages WHERE sender_id = ? OR recipient_id = ?
      GROUP BY pair_key
    ) WHERE firstSender = ? AND firstAt >= ?`)
    .bind(memberId, memberId, memberId, monthStartUtc()).first<{ count: number }>();
  return Number(row?.count ?? 0);
}

/** 手持ちの券の一覧。マイページの「無料券」に出す。**期限が近い順。** */
export async function listAdGifts(memberId: string) {
  await ensureDatabase();
  const today = jstDate();
  const rows = await env.DB.prepare(`SELECT id, source, days, days_left AS daysLeft,
      held_days AS heldDays, expires_on AS expiresOn, used_ad_id AS usedAdId, created_at AS createdAt
    FROM ad_gifts WHERE member_id = ?
    ORDER BY CASE WHEN expires_on = '' THEN 1 ELSE 0 END, expires_on, created_at`)
    .bind(memberId).all<{ id: string; source: string; days: number; daysLeft: number;
      heldDays: number; expiresOn: string; usedAdId: string; createdAt: string }>();
  // 並びは**使えるものが先**。期限切れを先頭に出すと、使える券がどれなのか
  // 分からない。同じ状態のなかでは期限の近い順（＝先に使われる順）。
  const order: Record<string, number> = { open: 0, held: 1, expired: 2, used: 3 };
  return rows.results.map((gift) => ({
    id: gift.id,
    days: Number(gift.days),
    daysLeft: Number(gift.daysLeft),
    heldDays: Number(gift.heldDays),
    expiresOn: gift.expiresOn,
    createdAt: gift.createdAt.slice(0, 10),
    // 券がいまどうなっているか。**画面で判定させない**（同じ判定が2か所に散る）。
    state: Number(gift.daysLeft) > 0 && (!gift.expiresOn || gift.expiresOn >= today) ? 'open'
      : Number(gift.heldDays) > 0 ? 'held'
      : Number(gift.daysLeft) > 0 ? 'expired'
      : 'used',
  })).sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9));
}

/** 管理画面に出す、配った結果のまとめ。**「今月」と「通算」の両方を出す。** */
export async function gachaSummary(readOnly = false) {
  if (!readOnly) await ensureDatabase();
  const month = `${jstMonth()}%`;
  const bySeason = await env.DB.prepare(`SELECT season, COUNT(*) AS draws, COALESCE(SUM(days), 0) AS days
    FROM gacha_days WHERE day LIKE ? GROUP BY season`)
    .bind(month).all<{ season: string; draws: number; days: number }>();
  const monthTotals = await env.DB.prepare(`SELECT COUNT(*) AS draws, COUNT(DISTINCT member_id) AS people,
    COALESCE(SUM(days), 0) AS days FROM gacha_days WHERE day LIKE ?`)
    .bind(month).first<{ draws: number; people: number; days: number }>();
  const allTotals = await env.DB.prepare(`SELECT COUNT(*) AS draws, COUNT(DISTINCT member_id) AS people,
    COALESCE(SUM(days), 0) AS days FROM gacha_days`)
    .first<{ draws: number; people: number; days: number }>();
  const used = await env.DB.prepare(`SELECT COALESCE(SUM(days - days_left), 0) AS days FROM ad_gifts
    WHERE source LIKE 'gacha:%'`).first<{ days: number }>();
  const season = gachaSeason();
  return {
    name: adGacha.name,
    open: gachaOpen(),
    /** いま出ている回の名前。 */
    seasonName: season?.name ?? '',
    month: jstMonth(),
    monthDraws: Number(monthTotals?.draws ?? 0),
    monthPeople: Number(monthTotals?.people ?? 0),
    monthDays: Number(monthTotals?.days ?? 0),
    capDaysPerMonth: adGacha.capDaysPerMonth,
    memberCapDaysPerMonth: adGacha.memberCapDaysPerMonth,
    totalDraws: Number(allTotals?.draws ?? 0),
    totalPeople: Number(allTotals?.people ?? 0),
    totalDays: Number(allTotals?.days ?? 0),
    usedDays: Number(used?.days ?? 0),
    seasons: adGacha.seasons.map((item) => ({
      key: item.key, name: item.name,
      draws: Number(bySeason.results.find((row) => row.season === item.key)?.draws ?? 0),
      days: Number(bySeason.results.find((row) => row.season === item.key)?.days ?? 0),
    })),
  };
}

/** 出稿できるランクかどうか。紹介を積んだ人だけが買える。 */
/** 広告は会員なら誰でも買える。ランクで変わるのは値段（割引）だけ。 */
export function canBuyAdSlot() {
  return true;
}

// リンク先は http/https だけ。javascript: などを弾く。
function cleanAdLink(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString().slice(0, 300);
  } catch {
    return '';
  }
}

export type AdExtendPreview = {
  id: string;
  startDate: string;
  endDate: string;
  placement: string;
  canExtend: boolean;
  reason: string;
  extraDaysMax: number;
  extraFrom: string;
  days: { date: string; remaining: number }[];
};

type OwnedAdPeriod = {
  id: string;
  startDate: string;
  endDate: string;
  placement: string;
  status: string;
  deletedAt: string;
};

async function ownedAdPeriod(memberId: string, adId: string) {
  return env.DB.prepare(`SELECT id, start_date AS startDate, end_date AS endDate, placement, status,
      deleted_at AS deletedAt FROM ad_slots WHERE id = ? AND member_id = ?`)
    .bind(adId, memberId).first<OwnedAdPeriod>();
}

/** 延長を始める日。掲載中・掲載予定は終了日の翌日、掲載終了後は今日から。 */
function adExtendFrom(endDate: string) {
  const now = today();
  if (!endDate) return '';
  return endDate < now ? now : shiftDate(endDate, 1);
}

/**
 * 掲載期間を延ばせるか。延ばせる日数は、対象開始日から連続して枠が空いている日数。
 * 掲載中・掲載予定は終了日の翌日、掲載終了後は今日から数える。
 * 他人の広告はここで弾く（member_id で絞る）。
 */
export async function previewAdExtend(memberId: string, adId: string): Promise<AdExtendPreview> {
  await ensureDatabase();
  await releaseStaleAdReservations();
  await releaseStaleAdExtends();
  const row = await ownedAdPeriod(memberId, adId);
  if (!row || row.deletedAt) throw new Error('この広告は延長できません。');

  const empty = { id: row.id, startDate: row.startDate, endDate: row.endDate, placement: row.placement, extraFrom: '', days: [] as AdExtendPreview['days'] };
  if (row.status === 'stopped') {
    return { ...empty, canExtend: false, reason: '掲載を停止している広告は延長できません。', extraDaysMax: 0 };
  }
  if (row.status !== 'active') {
    return { ...empty, canExtend: false, reason: 'この広告は延長できません。', extraDaysMax: 0 };
  }
  if (!row.endDate) {
    return { ...empty, canExtend: false, reason: 'この広告は延長できません。', extraDaysMax: 0 };
  }

  const ended = row.endDate < today();
  const from = adExtendFrom(row.endDate);
  const horizon = adExtendHorizon();
  if (from > horizon) {
    return { ...empty, extraFrom: from, canExtend: false, reason: 'これ以上先の日付までは延長できません。', extraDaysMax: 0 };
  }

  const span = inclusiveDayCount(from, horizon);
  const days = remainingByDay(await overlappingSlots(from, horizon, row.placement), from, span, placementSlots(row.placement));
  let extraDaysMax = 0;
  for (const day of days) {
    if (day.remaining <= 0) break;
    extraDaysMax += 1;
    // 1回の延長は、新規申し込みと同じく最長30日まで。
    if (extraDaysMax >= AD_MAX_DAYS_ALL) break;
  }
  if (extraDaysMax <= 0) {
    const reason = ended
      ? `本日（${formatDay(from)}）は満枠のため、掲載期間を延長できません。空きが出ましたらお試しください。`
      : `${formatDay(from)}は満枠のため、掲載期間を延長できません。空きが出ましたらお試しください。`;
    return { ...empty, extraFrom: from, canExtend: false, reason, extraDaysMax: 0, days };
  }
  return { ...empty, extraFrom: from, canExtend: true, reason: '', extraDaysMax, days };
}

/**
 * 掲載終了日を延ばす。holdForPayment のときは終了日を動かさず、余分な日だけ押さえる。
 * 押さえたあとに満枠になっていたら取り消す（reserveAdSlot と同じ）。
 */
export async function extendAdSlot(memberId: string, adId: string, extraDays: number, amountYen = 0, holdForPayment = false) {
  const preview = await previewAdExtend(memberId, adId);
  if (!preview.canExtend) throw new Error(preview.reason || 'この広告は延長できません。');
  if (!Number.isInteger(extraDays) || extraDays < 1 || extraDays > preview.extraDaysMax) {
    throw new Error(`延長できるのは1日から${preview.extraDaysMax}日までです。`);
  }

  const extraFrom = preview.extraFrom || adExtendFrom(preview.endDate);
  const newEnd = shiftDate(extraFrom, extraDays - 1);
  const relist = Boolean(preview.endDate && preview.endDate < today());
  const nextStart = relist ? extraFrom : preview.startDate;
  const limit = placementSlots(preview.placement);
  const full = remainingByDay(await overlappingSlots(extraFrom, newEnd, preview.placement), extraFrom, extraDays, limit)
    .find((day) => day.remaining <= 0);
  if (full) throw new Error(`${formatDay(full.date)}は満枠です。延長できる日数をお確かめください。`);

  const charge = Math.max(0, Math.round(amountYen));
  if (holdForPayment) {
    const held = await env.DB.prepare(`UPDATE ad_slots SET pending_end_date = ?, pending_extend_at = ?, pending_amount_yen = ?
      WHERE id = ? AND member_id = ? AND status = 'active' AND deleted_at = '' AND end_date = ?`)
      .bind(newEnd, new Date().toISOString(), charge, adId, memberId, preview.endDate).run();
    if (!held.meta.changes) throw new Error('この広告は延長できません。');
    const lost = remainingByDay(await overlappingSlots(extraFrom, newEnd, preview.placement), extraFrom, extraDays, limit)
      .find((day) => day.remaining < 0);
    if (lost) {
      await releaseAdExtend(adId);
      throw new Error(`${formatDay(lost.date)}は満枠になりました。延長できる日数をお確かめください。`);
    }
    return { endDate: newEnd, extraDays };
  }

  const updated = await env.DB.prepare(`UPDATE ad_slots SET start_date = ?, month = ?, end_date = ?, amount_yen = amount_yen + ?,
      pending_end_date = '', pending_extend_at = '', pending_amount_yen = 0
    WHERE id = ? AND member_id = ? AND status = 'active' AND deleted_at = '' AND end_date = ?`)
    .bind(nextStart, nextStart.slice(0, 7), newEnd, charge, adId, memberId, preview.endDate).run();
  if (!updated.meta.changes) throw new Error('この広告は延長できません。');

  const lost = remainingByDay(await overlappingSlots(extraFrom, newEnd, preview.placement), extraFrom, extraDays, limit)
    .find((day) => day.remaining < 0);
  if (lost) {
    await env.DB.prepare(`UPDATE ad_slots SET start_date = ?, month = ?, end_date = ?, amount_yen = CASE WHEN amount_yen >= ? THEN amount_yen - ? ELSE 0 END
      WHERE id = ? AND member_id = ? AND end_date = ?`)
      .bind(preview.startDate, preview.startDate.slice(0, 7), preview.endDate, charge, charge, adId, memberId, newEnd).run();
    throw new Error(`${formatDay(lost.date)}は満枠になりました。延長できる日数をお確かめください。`);
  }
  return { endDate: newEnd, extraDays };
}

/** 延長の支払いが済んだら、押さえていた終了日を確定する。webhookから呼ぶ。 */
export async function confirmAdExtend(adId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT start_date AS startDate, end_date AS endDate,
      pending_end_date AS pendingEndDate, pending_amount_yen AS pendingAmountYen
    FROM ad_slots WHERE id = ? AND status = 'active' AND deleted_at = ''`)
    .bind(adId).first<{ startDate: string; endDate: string; pendingEndDate: string; pendingAmountYen: number }>();
  if (!row?.pendingEndDate) return;
  const relist = Boolean(row.endDate && row.endDate < today());
  const nextStart = relist ? today() : row.startDate;
  await env.DB.prepare(`UPDATE ad_slots SET start_date = ?, month = ?, end_date = ?, amount_yen = amount_yen + ?,
      pending_end_date = '', pending_extend_at = '', pending_amount_yen = 0
    WHERE id = ? AND pending_end_date = ? AND status = 'active' AND deleted_at = ''`)
    .bind(nextStart, nextStart.slice(0, 7), row.pendingEndDate, Math.max(0, row.pendingAmountYen), adId, row.pendingEndDate).run();
}

/** 延長の支払いをやめたとき、押さえていた余分な日を返す。 */
export async function releaseAdExtend(adId: string) {
  await ensureDatabase();
  await env.DB.prepare(`UPDATE ad_slots SET pending_end_date = '', pending_extend_at = '', pending_amount_yen = 0
    WHERE id = ? AND pending_end_date <> ''`).bind(adId).run();
}

// --- トップバナーの出稿枠 ここまで ---------------------------------------------

// --- 探している人アンケート ここから ------------------------------------------

export type SurveyIntroduction = {
  id: string;
  memberId: string;
  displayName: string;
  company: string;
  positionTitle: string;
  venue: string;
  primaryIndustry: string;
  industries: string[];
  avatarUrl: string;
  note: string;
  createdAt: string;
};

export type MatchingSurvey = {
  id: string;
  title: string;
  industryTags: string[];
  details: string;
  status: 'new' | 'introduced' | 'closed';
  createdAt: string;
  introductions: SurveyIntroduction[];
};

/** 自分が答えたアンケートと、運営から紹介された同じ会場の会員。 */
export async function getMatchingSurveys(memberId: string): Promise<MatchingSurvey[]> {
  await ensureDatabase();
  const surveys = await env.DB.prepare(`SELECT id, title, industry_tags AS industryTagsJson,
      details, status, created_at AS createdAt
    FROM matching_surveys WHERE member_id = ? ORDER BY created_at DESC LIMIT 30`)
    .bind(memberId).all<{ id: string; title: string; industryTagsJson: string; details: string; status: string; createdAt: string }>();
  if (!surveys.results.length) return [];

  const introductions = await env.DB.prepare(`SELECT si.id, si.survey_id AS surveyId,
      m.id AS memberId, m.display_name AS displayName, m.company, m.position_title AS positionTitle,
      m.venue, m.primary_industry AS primaryIndustry, m.industries_json AS industriesJson, m.avatar_key AS avatarKey,
      m.avatar_version AS avatarVersion, si.note, si.created_at AS createdAt
    FROM survey_introductions si JOIN members m ON m.id = si.member_id
    WHERE si.survey_id IN (${surveys.results.map(() => '?').join(',')})
    ORDER BY si.created_at`)
    .bind(...surveys.results.map((row) => row.id))
    .all<{ id: string; surveyId: string; memberId: string; displayName: string; company: string;
      positionTitle: string; venue: string; primaryIndustry: string; industriesJson: string; avatarKey: string;
      avatarVersion: number; note: string; createdAt: string }>();

  return surveys.results.map(({ industryTagsJson, status, ...survey }) => ({
    ...survey,
    industryTags: parseStringArray(industryTagsJson),
    status: status === 'introduced' || status === 'closed' ? status : 'new',
    introductions: introductions.results.filter((row) => row.surveyId === survey.id).map((row) => ({
      id: row.id, memberId: row.memberId, displayName: row.displayName, company: row.company,
      positionTitle: row.positionTitle, venue: row.venue, primaryIndustry: row.primaryIndustry, industries: memberIndustryLabels(row.industriesJson, row.primaryIndustry),
      avatarUrl: avatarUrl(row.memberId, row.avatarKey, row.avatarVersion), note: row.note, createdAt: row.createdAt,
    })),
  }));
}

export async function createMatchingSurvey(user: SessionUser, input: { title: string; industryTags: string[]; details: string }) {
  await upsertMember(user);
  const title = input.title.trim().slice(0, 120);
  const details = input.details.trim().slice(0, 800);
  const industryTags = [...new Set(input.industryTags.filter(isIndustry))].slice(0, 3);
  if (title.length < 5) throw new Error('探している仕事や相手を、もう少し詳しく入力してください。');
  if (!industryTags.length) throw new Error('探している業種を1つ以上選んでください。');

  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM matching_surveys WHERE member_id = ? AND created_at >= ?')
    .bind(user.userId, dayAgo).first<{ count: number }>();
  if (Number(recent?.count ?? 0) >= 5) throw new Error('1日に送れるアンケートは5件までです。');

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO matching_surveys
      (id, member_id, title, industry_tags, details, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'new', ?, ?)`)
    .bind(id, user.userId, title, JSON.stringify(industryTags), details, now, now).run();
  return id;
}

export async function closeMatchingSurvey(memberId: string, surveyId: string) {
  await ensureDatabase();
  await env.DB.prepare("UPDATE matching_surveys SET status = 'closed', updated_at = ? WHERE id = ? AND member_id = ?")
    .bind(new Date().toISOString(), surveyId, memberId).run();
}

// --- 探している人アンケート ここまで ------------------------------------------

// --- 機能改善の受け口 ここから ------------------------------------------------
// 会員が「こうしてほしい」を送れるようにする。運営はD1を見て拾う。
// 画像は受け取らない（保存も配信も増やさないため）。

export async function createFeedback(user: SessionUser, input: { category: FeedbackCategory; body: string }) {
  await upsertMember(user);
  const body = input.body.trim().slice(0, 1000);
  if (!body) throw new Error('内容を入力してください。');

  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const sent = await env.DB.prepare('SELECT COUNT(*) AS count FROM feedback WHERE member_id = ? AND created_at >= ?')
    .bind(user.userId, dayAgo).first<{ count: number }>();
  if (Number(sent?.count ?? 0) >= FEEDBACK_PER_DAY) {
    throw new Error(`1日に送れるご意見は${FEEDBACK_PER_DAY}件までです。また明日お聞かせください。`);
  }

  await env.DB.prepare('INSERT INTO feedback (id, member_id, category, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), user.userId, input.category, body, 'new', new Date().toISOString()).run();
}

/** その会員がこれまでに送った件数。「届いています」と返すために使う。 */
export async function countFeedback(memberId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM feedback WHERE member_id = ?')
    .bind(memberId).first<{ count: number }>();
  return Number(row?.count ?? 0);
}
// --- 機能改善の受け口 ここまで ------------------------------------------------

// --- 案件への異議申し立て ここから --------------------------------------------

export async function createRequestReport(user: SessionUser, requestId: string, input: { reason: RequestReportReason; details: string }) {
  await upsertMember(user);
  const target = await env.DB.prepare('SELECT author_id AS authorId FROM requests WHERE id = ?')
    .bind(requestId).first<{ authorId: string }>();
  if (!target) throw new Error('この案件は見つかりませんでした。');
  if (target.authorId === user.userId) throw new Error('自分の案件には異議申し立てできません。');

  const details = input.details.trim().slice(0, 1000);
  if (input.reason === 'other' && details.length < 5) {
    throw new Error('理由をもう少し詳しく入力してください。');
  }

  const existing = await env.DB.prepare('SELECT id FROM request_reports WHERE request_id = ? AND reporter_id = ?')
    .bind(requestId, user.userId).first<{ id: string }>();
  if (existing) throw new Error('この案件への異議申し立ては、すでに運営へ届いています。');

  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM request_reports WHERE reporter_id = ? AND created_at >= ?')
    .bind(user.userId, dayAgo).first<{ count: number }>();
  if (Number(recent?.count ?? 0) >= 10) throw new Error('1日に送れる異議申し立ては10件までです。');

  await env.DB.prepare(`INSERT INTO request_reports
    (id, request_id, reporter_id, reason, details, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'new', ?)`).bind(
      crypto.randomUUID(), requestId, user.userId, input.reason, details, new Date().toISOString(),
    ).run();
}

// --- 案件への異議申し立て ここまで --------------------------------------------

// --- 案件へのコメント（廃止）------------------------------------------
// コメント欄はやめた。にぎわいは、実際に人が動いた数（オファーとリファラルの
// 件数）で見せている。読み書きの経路は全部外してある。
//
// **表そのものは残してある。** 投稿や会員を消したときの後片づけ
// （DELETE FROM request_comments）がここを見るので、無いと古いデータベースでも
// 新しいデータベースでも掃除が転ぶ。中身が要らなくなったら、手で1回
//   npx wrangler d1 execute tasuki --remote --command "DELETE FROM request_comments"
// を流せばよい。**消す操作をデプロイに混ぜない。** 取り返しがつかないので、
// 人が決めて人が流す。

// --- 個別メッセージ ここから -------------------------------------------------
// **2人だけのやり取りは2か所に分かれている。**
//   1. 案件へのオファーのやり取り（introduction_messages）
//   2. 広告へのオファーのやり取り（ad_introduction_messages）
// 会員から見ればどちらも「あの人とのやり取り」なので、1つの箱にまとめて出す。
// 表を統合はしない。既に入っているやり取りを移す危険を負う値打ちがない。

export type MessageThread = {
  /** 既読の記録に使う名前。thread_reads.thread_key と同じもの。 */
  key: string;
  /** intro＝案件へのオファー／ad＝広告へのオファー／dm＝会員へじかに送ったもの */
  kind: 'intro' | 'ad' | 'dm';
  /**
   * やり取りを開くときに渡すID。広告へのオファーは `ad:` が付く
   * （`listIntroductionMessages` が、その印で見に行く表を決める）。
   */
  chatId: string;
  /** もとになった案件／広告のID。 */
  requestId: string;
  /** 何についてのやり取りか（案件や広告の題名）。 */
  title: string;
  /**
   * 中身を見せていないか。**無料プランのまま、届いたオファーの中身は読めない。**
   * 一覧に出す最後の1通も、locked のときは空にして送る。画面で隠すだけだと、
   * 通信を覗けば読めてしまう。送った側は無料でもずっと読める。
   */
  locked: boolean;
  partnerId: string;
  partnerName: string;
  partnerCompany: string;
  partnerAvatarUrl: string;
  lastBody: string;
  lastAt: string;
  unread: number;
  /**
   * このやり取りのきっかけになったオファーそのもの。
   * **会話の1通目として、やり取りの画面の先頭に出す。** 何の話か分からないまま
   * 返事だけ並んでいても、答えようがない。中身を見せていないときは空。
   */
  offer: { kind: 'self' | 'referral'; body: string; at: string; mine: boolean };
};

/**
 * まだ返事が1通も無いときに、一覧へ出す1行。
 *
 * **オファーの中身をそのまま出す。** 受け取った人にいちばん要るのは
 * 「誰が、どういう理由で手を挙げたか」なので、定型文より本人の言葉が効く。
 * 空で出してきた人のぶんだけ、代わりの短い言葉を置く。
 */
function openingLine(kind: string, fitReason: string, mine: boolean) {
  const body = String(fitReason || '').trim();
  if (body) return body;
  const what = kind === 'self' ? 'オファー' : 'リファラル';
  return mine ? `${what}を送りました` : `${what}が届いています`;
}

/** 相手の顔ぶれ。どちらが自分かで、出す相手が入れ替わる。 */
type ThreadRow = {
  introductionId: string; requestId: string;
  /** じかのやり取りだけが持つ、2人ぶんの鍵。 */
  pairKey: string;
  /** オファーを出した日時と、出した人。まだ1通もやり取りが無いときに使う。 */
  offerAt: string; introducerId: string; kind: string; fitReason: string;
  lastBody: string; lastMessageAt: string | null; lastReadAt: string | null;
  unread: number; title: string;
  ownerId: string; ownerName: string; ownerCompany: string; ownerAvatarKey: string; ownerAvatarVersion: number;
  otherId: string; otherName: string; otherCompany: string; otherAvatarKey: string; otherAvatarVersion: number;
};

function partnerOf(row: ThreadRow, viewerId: string) {
  const owner = viewerId === row.ownerId;
  const id = owner ? row.otherId : row.ownerId;
  return {
    partnerId: id,
    partnerName: owner ? row.otherName : row.ownerName,
    partnerCompany: owner ? row.otherCompany : row.ownerCompany,
    partnerAvatarUrl: avatarUrl(id,
      owner ? row.otherAvatarKey : row.ownerAvatarKey,
      owner ? row.otherAvatarVersion : row.ownerAvatarVersion),
  };
}

/**
 * その人の個別メッセージを、新しい順にまとめて返す。
 *
 * 未読は「自分が送ったのではない、最後に読んだ時より後の通数」。1通ずつ既読の
 * 印を持つと行が増え続けるので、`thread_reads` には**いつまで読んだか**だけ置く。
 *
 * SQLiteでは MAX() を使うと、同じ行のほかの列も**その最大の行のもの**が返る。
 * 最後の1通の本文を出すのにこれを使っている。
 */
export async function getMessageThreads(viewerId: string): Promise<MessageThread[]> {
  await ensureDatabase();
  if (!viewerId) return [];
  // まだ読んでいない通数。自分が送ったぶんは数えない。
  // **やり取りが1通も無いオファーもあるので、LEFT JOIN で NULL が来る。**
  // その行はここでは数えず、オファー本体のぶんをあとで足す。
  const unread = "SUM(CASE WHEN n.sender_id IS NOT NULL AND n.sender_id != ? AND n.created_at > COALESCE(t.last_read_at, '') THEN 1 ELSE 0 END) AS unread";
  const people = (owner: string, other: string) => `
    ${owner}.id AS ownerId, ${owner}.display_name AS ownerName, ${owner}.company AS ownerCompany,
    ${owner}.avatar_key AS ownerAvatarKey, ${owner}.avatar_version AS ownerAvatarVersion,
    ${other}.id AS otherId, ${other}.display_name AS otherName, ${other}.company AS otherCompany,
    ${other}.avatar_key AS otherAvatarKey, ${other}.avatar_version AS otherAvatarVersion`;

  // **数えるもとはオファーそのもの。やり取りの本文ではない。**
  // 以前はメッセージの表から数えていたので、送ったばかりで誰もまだ返事を
  // 書いていないオファーが1件も出なかった。会員から見れば、オファーを
  // 出した時点でその人との話は始まっている。
  const [offers, adOffers, directs] = await env.DB.batch<ThreadRow & Record<string, string>>([
    // 1. 案件へのオファー
    env.DB.prepare(`SELECT i.id AS introductionId, i.request_id AS requestId,
      i.created_at AS offerAt, i.introducer_id AS introducerId, i.kind AS kind, i.fit_reason AS fitReason,
      n.body AS lastBody, MAX(n.created_at) AS lastMessageAt,
      t.last_read_at AS lastReadAt, r.title AS title, ${unread},
      ${people('mo', 'mi')}
      FROM introductions i
      JOIN requests r ON r.id = i.request_id
      JOIN members mo ON mo.id = r.author_id
      JOIN members mi ON mi.id = i.introducer_id
      LEFT JOIN introduction_messages n ON n.introduction_id = i.id
      LEFT JOIN thread_reads t ON t.member_id = ? AND t.thread_key = 'intro:' || i.id
      WHERE r.author_id = ? OR i.introducer_id = ?
      GROUP BY i.id`).bind(viewerId, viewerId, viewerId, viewerId),
    // 2. 広告へのオファー
    env.DB.prepare(`SELECT i.id AS introductionId, i.ad_id AS requestId,
      i.created_at AS offerAt, i.introducer_id AS introducerId, i.kind AS kind, i.fit_reason AS fitReason,
      n.body AS lastBody, MAX(n.created_at) AS lastMessageAt,
      t.last_read_at AS lastReadAt, a.title AS title, ${unread},
      ${people('mo', 'mi')}
      FROM ad_introductions i
      JOIN ad_slots a ON a.id = i.ad_id
      JOIN members mo ON mo.id = a.member_id
      JOIN members mi ON mi.id = i.introducer_id
      LEFT JOIN ad_introduction_messages n ON n.ad_introduction_id = i.id
      LEFT JOIN thread_reads t ON t.member_id = ? AND t.thread_key = 'ad:' || i.id
      WHERE a.member_id = ? OR i.introducer_id = ?
      GROUP BY i.id`).bind(viewerId, viewerId, viewerId, viewerId),
    // 3. 会員へじかに送ったやり取り。案件にも広告にもぶら下がらない。
    // **相手ごとに1本**なので、まとめるのは pair_key。
    env.DB.prepare(`SELECT n.pair_key AS pairKey, n.body AS lastBody, MAX(n.created_at) AS lastMessageAt,
      t.last_read_at AS lastReadAt,
      SUM(CASE WHEN n.sender_id != ? AND n.created_at > COALESCE(t.last_read_at, '') THEN 1 ELSE 0 END) AS unread,
      p.id AS otherId, p.display_name AS otherName, p.company AS otherCompany,
      p.avatar_key AS otherAvatarKey, p.avatar_version AS otherAvatarVersion
      FROM direct_messages n
      JOIN members p ON p.id = CASE WHEN n.sender_id = ? THEN n.recipient_id ELSE n.sender_id END
      LEFT JOIN thread_reads t ON t.member_id = ? AND t.thread_key = '${DIRECT_PREFIX}' || n.pair_key
      WHERE n.sender_id = ? OR n.recipient_id = ?
      GROUP BY n.pair_key`).bind(viewerId, viewerId, viewerId, viewerId, viewerId),
  ]);

  // **受け取る側が無料プランなら、中身は渡さない。** 届いていること自体は
  // 出す（それが分からないと、上げる理由が伝わらない）が、最後の1通は空にする。
  const canRead = can(await getPlanState(viewerId), 'receive_introductions');
  const build = (kind: 'intro' | 'ad') => (row: ThreadRow & Record<string, string>) => {
    const locked = !canRead && viewerId === row.ownerId;
    const mine = row.introducerId === viewerId;
    // まだ1通もやり取りが無ければ、オファーそのものを1通目として扱う。
    const lastMessageAt = row.lastMessageAt ?? '';
    const started = Boolean(lastMessageAt);
    // 受け取った側から見れば、そのオファー自体がまだ読んでいない1件。
    const offerUnread = !mine && row.offerAt > (row.lastReadAt || '') ? 1 : 0;
    return {
      key: `${kind}:${row.introductionId}`,
      kind,
      // 広告のぶんは `ad:` を付ける。やり取りを読む側が、この印で表を選ぶ。
      chatId: kind === 'ad' ? `${AD_OFFER_PREFIX}${row.introductionId}` : row.introductionId,
      requestId: row.requestId,
      title: row.title || (kind === 'ad' ? '広告' : '案件'),
      locked,
      ...partnerOf(row, viewerId),
      lastBody: locked ? '' : started ? row.lastBody : openingLine(row.kind, row.fitReason, mine),
      lastAt: lastMessageAt > row.offerAt ? lastMessageAt : row.offerAt,
      unread: (Number(row.unread) || 0) + offerUnread,
      offer: {
        kind: row.kind === 'self' ? 'self' as const : 'referral' as const,
        body: locked ? '' : String(row.fitReason || ''),
        at: row.offerAt,
        mine,
      },
    };
  };
  // じかのやり取りには「きっかけのオファー」が無い。**関所も無い**
  // （中身を伏せるのは、届いたオファーの話であって、会話そのものではない）。
  const buildDirect = (row: ThreadRow & Record<string, string>): MessageThread => ({
    key: `${DIRECT_PREFIX}${row.pairKey}`,
    kind: 'dm',
    chatId: `${DIRECT_PREFIX}${row.otherId}`,
    requestId: '',
    title: '',
    locked: false,
    partnerId: row.otherId,
    partnerName: row.otherName,
    partnerCompany: row.otherCompany,
    partnerAvatarUrl: avatarUrl(row.otherId, row.otherAvatarKey, Number(row.otherAvatarVersion)),
    lastBody: row.lastBody ?? '',
    lastAt: row.lastMessageAt ?? '',
    unread: Number(row.unread) || 0,
    offer: { kind: 'referral', body: '', at: '', mine: false },
  });

  const threads: MessageThread[] = [
    ...offers.results.map(build('intro')),
    ...adOffers.results.map(build('ad')),
    ...directs.results.map(buildDirect),
  ];
  // 自分の一覧から消したやり取り。**隠したあとに動きがあれば、また出す。**
  const hidden = await env.DB.prepare('SELECT thread_key AS key, hidden_at AS hiddenAt FROM thread_hides WHERE member_id = ?')
    .bind(viewerId).all<{ key: string; hiddenAt: string }>();
  const hiddenAt = new Map(hidden.results.map((row) => [row.key, row.hiddenAt]));
  // 自分ひとりのやり取り（相手がいない）は出さない。数合わせにしかならない。
  const blockedIds = await (await import('./moderation')).blockedMemberIds(viewerId);
  return threads.filter((thread) => thread.partnerId && thread.partnerId !== viewerId && !blockedIds.has(thread.partnerId))
    .filter((thread) => {
      const since = hiddenAt.get(thread.key);
      if (!since) return true;
      // 最後の動き＝やり取りの最終メッセージか、1通も無ければオファーそのもの。
      return (thread.lastAt || thread.offer.at || '') > since;
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** 未読の合計。下のメニューの数字に使う。 */
export async function getUnreadMessageCount(viewerId: string) {
  return (await getMessageThreads(viewerId)).reduce((total, thread) => total + thread.unread, 0);
}

/**
 * やり取りを**自分の一覧から**消す。相手の一覧はそのまま。
 *
 * 相手のぶんまで消すと、片方が2人ぶんの記録を捨てられることになる。
 * 仕事の話なので、そこは触らせない。1通ずつの削除（`deleteMessage`）は
 * 自分の発言を取り消すもので、こちらとは別の話。
 *
 * **やり取りそのものは消えない。** 相手から新しく届けば、また一覧に出る。
 */
export async function hideMessageThread(user: SessionUser, threadKey: string) {
  await ensureDatabase();
  const key = threadKey.trim().slice(0, 200);
  if (!key) throw new Error('どのやり取りか分かりませんでした。');
  await env.DB.prepare(`INSERT INTO thread_hides (member_id, thread_key, hidden_at) VALUES (?, ?, ?)
    ON CONFLICT(member_id, thread_key) DO UPDATE SET hidden_at = excluded.hidden_at`)
    .bind(user.userId, key, new Date().toISOString()).run();
}

/**
 * ここまで読んだ、と記録する。
 *
 * **どのやり取りかは名前で受け取る。** 相手を確かめずに書けるが、書けるのは
 * 自分の既読の記録だけなので、他人のやり取りが読めるようになるわけではない。
 */
export async function markThreadRead(user: SessionUser, threadKey: string) {
  await ensureDatabase();
  const key = threadKey.trim().slice(0, 200);
  if (!key) return;
  await env.DB.prepare(`INSERT INTO thread_reads (member_id, thread_key, last_read_at) VALUES (?, ?, ?)
    ON CONFLICT(member_id, thread_key) DO UPDATE SET last_read_at = excluded.last_read_at`)
    .bind(user.userId, key, new Date().toISOString()).run();
}
// --- 個別メッセージ ここまで -------------------------------------------------

// --- プラン（無料 / 有料）ここから ------------------------------------------
// 会員かどうか（membership_status）と、お金を払っているか（plan）は別の軸。
// 判定そのものは app/entitlements.ts に置いてある。

export type PlanSummary = PlanState & { activePlan: Plan; paid: boolean; source: string;
  /** 契約しているプラン。特典を除いたもの。特典が切れたらここへ戻る。 */
  contracted: Plan;
  /** 招待特典で開いているプラン。無ければ free。 */
  bonus: Plan;
  requestsThisMonth: number; requestLimit: number; requestsLeft: number;
  /** 契約ではなく運営の特典で開いているか。画面の書き分けに使う。 */
  adminPlan: boolean;
  /** 開設キャンペーンで開いているか。画面はこれを見て購入のボタンを引っ込める。 */
  campaign: boolean;
  /** キャンペーンの終わり（YYYY-MM-DD）。動いていないときは空。 */
  campaignUntil: string;
};

export async function getPlanState(memberId: string): Promise<PlanState> {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT email, plan, plan_period_end AS planPeriodEnd,
      bonus_plan AS bonusPlan, bonus_period_end AS bonusPeriodEnd FROM members WHERE id = ?`)
    .bind(memberId).first<{ email: string; plan: string; planPeriodEnd: string; bonusPlan: string; bonusPeriodEnd: string }>();
  // **実効プランに通してから返す。** can() も limits() もここを通るので、
  // 運営が課金なしで全機能を使えるのも、Stripeのwebhookで落ちないのも、
  // すべてこの1行で決まる（app/effective-plan.ts）。
  return effectivePlanState(row?.email ?? '', {
    plan: toPlan(row?.plan), planPeriodEnd: row?.planPeriodEnd ?? '',
    bonusPlan: toPlan(row?.bonusPlan), bonusPeriodEnd: row?.bonusPeriodEnd ?? '',
  });
}

/**
 * 日本時間での「今月1日の0時」を、UTCの瞬間で返す。
 *
 * `requests.created_at` はUTCで入っているので、境目もUTCの値でないと比べられない。
 * 日本の9月1日0時は、UTCでは8月31日15時。
 */
export function monthStartUtc(now = new Date()) {
  const jst = new Date(now.getTime() + 9 * 3600_000);
  return new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), 1) - 9 * 3600_000).toISOString();
}

/**
 * 今月の投稿数。区切りは**カレンダーの月**で、入会日は関係ない。毎月1日に戻る。
 *
 * 数えるのは日本時間の月。もとは `new Date().toISOString().slice(0,7)` と
 * UTCで区切っていたので、日本の1日の0時〜8時59分に投稿しようとすると、
 * UTCではまだ前月の末日で**前の月の枠から引かれていた**。使う人から見ると
 * 「1日になったのに、まだ投稿できない」時間が毎月9時間あった。
 */
export async function countRequestsThisMonth(memberId: string) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM requests WHERE author_id = ? AND created_at >= ?')
    .bind(memberId, monthStartUtc()).first<{ count: number }>();
  return Number(row?.count ?? 0);
}


export async function getPlanSummary(memberId: string): Promise<PlanSummary> {
  const state = await getPlanState(memberId);
  const requestsThisMonth = await countRequestsThisMonth(memberId);
  const row = await env.DB.prepare('SELECT plan_source AS source, email, plan AS storedPlan, plan_period_end AS storedPlanEnd FROM members WHERE id = ?')
    .bind(memberId).first<{ source: string; email: string; storedPlan:string; storedPlanEnd:string }>();
  const cap = limits(state);
  return {
    ...state, activePlan: currentPlan(state), paid: isPaid(state), source: row?.source ?? '',
    adminPlan: isPlanOverridden(row?.email ?? ''),
    campaign: campaignPlan(state) !== 'free', campaignUntil: state.campaignPeriodEnd ?? '',
    contracted: contractedPlan({plan:toPlan(row?.storedPlan),planPeriodEnd:row?.storedPlanEnd??''}), bonus: bonusPlan(state),
    requestsThisMonth, requestLimit: cap.requestsPerMonth, requestsLeft: remainingRequests(state, requestsThisMonth),
  };
}

/**
 * 無料月クレジット1件ぶん、招待特典のスタンダードを1ヶ月延ばす。
 * 契約しているプランとは別の列に書くので、あとで契約しても特典は消えない。
 * 特典が切れたら、契約しているプラン（無ければ無料）に戻る。
 */
async function grantProMonth(memberId: string) {
  const state = await getPlanState(memberId);
  // **キャンペーン中にたまった分は、キャンペーンが終わってから始める。**
  // 期間中は全員がスタンダードなので、そこで1ヶ月を消費させると、
  // 招待しても何も増えないのと同じになる（招待する理由が無くなる）。
  const startFrom = [state.bonusPeriodEnd ?? '', campaignPlan(state) !== 'free' ? (state.campaignPeriodEnd ?? '') : '']
    .sort().pop() ?? '';
  await env.DB.prepare('UPDATE members SET bonus_plan = ?, bonus_period_end = ? WHERE id = ?')
    .bind('standard', extendedPlanEnd(startFrom), memberId).run();
}
// --- プランここまで ---------------------------------------------------------

// --- Stripe と会員の対応づけ -------------------------------------------------
// 決済そのものは app/api/billing/ が扱う。ここは保存と読み出しだけ。

export type StripeLink = { customerId: string; subscriptionId: string; email: string; displayName: string; interval: BillingCycle };

export async function getStripeLink(memberId: string): Promise<StripeLink> {
  await ensureDatabase();
  const row = await env.DB.prepare(`SELECT stripe_customer_id AS customerId, stripe_subscription_id AS subscriptionId,
      email, display_name AS displayName, plan_interval AS interval FROM members WHERE id = ?`)
    .bind(memberId).first<StripeLink>();
  return {
    customerId: row?.customerId ?? '', subscriptionId: row?.subscriptionId ?? '',
    email: row?.email ?? '', displayName: row?.displayName ?? '',
    interval: toBillingCycle(row?.interval),
  };
}

export async function saveStripeCustomer(memberId: string, customerId: string) {
  await env.DB.prepare('UPDATE members SET stripe_customer_id = ? WHERE id = ?').bind(customerId, memberId).run();
}

/** Stripeの顧客IDから会員を引く。webhookは会員IDを持たないことがあるため。 */
export async function findMemberByStripeCustomer(customerId: string) {
  await ensureDatabase();
  const row = await env.DB.prepare('SELECT id FROM members WHERE stripe_customer_id = ?')
    .bind(customerId).first<{ id: string }>();
  return row?.id ?? '';
}

/**
 * Stripeの購読状態をこちらのプランに反映する。webhookからだけ呼ぶ。
 * 期限は Stripe が持っているので、こちらの plan_period_end は
 * 「いつまで使えるか」を写しておくだけ。解約されたら free に戻す。
 */
export async function applyStripeSubscription(input: {
  memberId: string; plan: Plan; cycle: BillingCycle; subscriptionId: string; periodEnd: string; active: boolean;
}) {
  await ensureDatabase();
  const plan = input.active ? input.plan : 'free';
  await env.DB.prepare(`UPDATE members SET plan = ?, plan_period_end = ?, plan_source = ?, stripe_subscription_id = ?, plan_interval = ?
    WHERE id = ?`)
    .bind(plan, input.active ? input.periodEnd : '', input.active ? 'stripe' : '', input.active ? input.subscriptionId : '',
      input.active ? input.cycle : 'month', input.memberId)
    .run();
}

/** 請求に当てていない無料月クレジットを、古い順に取り出す。 */
export async function unappliedReferralCredits(memberId: string) {
  await ensureDatabase();
  const rows = await env.DB.prepare(`SELECT id FROM referral_credits
    WHERE inviter_id = ? AND status = 'earned' AND applied_month = '' ORDER BY earned_at`)
    .bind(memberId).all<{ id: string }>();
  return rows.results.map((row) => row.id);
}

/** 無料月クレジットを使ったことにする。二重に使わないため。 */
export async function markReferralCreditsApplied(ids: string[], month: string) {
  if (!ids.length) return;
  const placeholders = ids.map(() => '?').join(',');
  await env.DB.prepare(`UPDATE referral_credits SET applied_month = ? WHERE id IN (${placeholders})`)
    .bind(month, ...ids).run();
}
// --- Stripe ここまで ---------------------------------------------------------


// --- 会員紹介（招待）ここから -------------------------------------------------
// ルールは docs/referral-program-ja.md が正。
// いまは「招待した人数でランクが上がる」だけ。無料月の特典は止めてある。

/**
 * 招待の無料月（1人招待すると会費が1ヶ月無料）を配るかどうか。
 *
 * **いまは止めている。** 期間中は全員がスタンダードを無料で使えるので、
 * そのうえに無料月を重ねても、招待する側には何も増えない。
 *
 * 仕組みそのものは残してあるので、ここを `true` に戻せばまた動く。
 * すでに `referral_credits` にある記録も消していない。
 * 招待リンク・招待コード・招待人数によるランクは、これとは別の仕組みなので
 * ここを切っても止まらない。
 */
export const REFERRAL_FREE_MONTHS = false;
/**
 * 招待した人が「続いた」と認める日数。
 *
 * 画面の文言もここから作る（`qualifyDays`）ので、数字を直に書いた場所は無い。
 * ここを変えれば、招待ページもプラン欄も揃って変わる。
 */
export const REFERRAL_QUALIFY_DAYS = 7;
/** 1人が受け取れる無料月の合計。年ごとではなく、通算の上限。 */
export const REFERRAL_CAP_TOTAL = 6;

export type ReferralSummary = {
  code: string;
  invitedCount: number;      // 招待リンクから登録した人の数
  waitingCount: number;      // 利用を止めている人（承認待ちは廃止したので通常は0）
  activeCount: number;       // 承認されて利用中
  qualifyingCount: number;   // 利用中だが30日に届いていない
  earnedMonths: number;      // 無料になった月の数（年の上限内）
  waitingCredits: number;    // 資格は満たしたが、年の枠が空くのを待っているぶん
  appliedMonths: number;     // 運営が請求で使い終わったぶん
  remaining: number;         // あと何ヶ月ぶん受け取れるか（通算）
  capTotal: number;
  qualifyDays: number;
  freeMonths: boolean;       // 無料月の特典を配っているか。falseなら画面から文言を消す
};

const inviteAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomInviteCode() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => inviteAlphabet[byte % inviteAlphabet.length]).join('');
}

/** 会員の招待コード。無ければ作る。 */
export async function getOrCreateInviteCode(memberId: string) {
  await ensureDatabase();
  const existing = await env.DB.prepare('SELECT invite_code AS inviteCode FROM members WHERE id = ?')
    .bind(memberId).first<{ inviteCode: string }>();
  if (existing?.inviteCode) return existing.inviteCode;

  // 衝突しても致命的ではないが、念のため空いているコードを探す。
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = randomInviteCode();
    const taken = await env.DB.prepare('SELECT id FROM members WHERE invite_code = ?').bind(code).first<{ id: string }>();
    if (taken) continue;
    await env.DB.prepare('UPDATE members SET invite_code = ? WHERE id = ? AND invite_code = \'\'').bind(code, memberId).run();
    const saved = await env.DB.prepare('SELECT invite_code AS inviteCode FROM members WHERE id = ?')
      .bind(memberId).first<{ inviteCode: string }>();
    if (saved?.inviteCode) return saved.inviteCode;
  }
  throw new Error('招待リンクを作れませんでした。');
}

/** 招待コードの持ち主。利用中の会員でなければ招待は無効。 */
export async function findInviterByCode(code: string) {
  await ensureDatabase();
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return null;
  const inviter = await env.DB.prepare(`SELECT id, display_name AS displayName, venue, company, membership_status AS status
    FROM members WHERE invite_code = ?`).bind(trimmed).first<{ id: string; displayName: string; venue: string; company: string; status: MembershipStatus }>();
  if (!inviter || inviter.status !== 'active') return null;
  return inviter;
}

/**
 * 招待リンクから来た人を登録する。ここでは利用権限を与えない。
 * 運営が `active` にするまでは `invited` のまま。招待でゲートを緩めない。
 */
/**
 * 先行テストの枠。**先着50名まで、Googleでログインした人をそのまま会員にする。**
 *
 * 立ち上げのあいだ、運営が1人ずつD1へ入れて回るのは現実的ではない。
 * かといって誰でも入れるようにはできないので、人数で上限を切る。
 * 枠が埋まったら、この経路は自動的に閉じる（招待リンク経由だけが残る）。
 *
 * 数えるのは `membership_source = 'early_access'` の行だけ。運営が手で入れた
 * 会員や、招待から入った会員は枠を消費しない。
 */
export const EARLY_ACCESS_LIMIT = 50;

export async function earlyAccessCount() {
  await ensureDatabase();
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM members WHERE membership_source = 'early_access'")
    .first<{ count: number }>();
  return Number(row?.count ?? 0);
}

/**
 * 先行枠でそのまま会員にする。枠が埋まっていれば null を返す。
 * すでに会員なら、ここは呼ばれない（先に startMemberSessionByEmail が通る）。
 */
export async function registerEarlyAccessMember(rawEmail: string, displayName: string) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  if (!email) return null;
  if (await earlyAccessCount() >= EARLY_ACCESS_LIMIT) return null;

  const now = new Date().toISOString();
  // 競り合って51人目が入らないよう、枠の数を条件に入れてから書く。
  const result = await env.DB.prepare(`INSERT INTO members (id, email, display_name, venue, membership_status, membership_source, activated_at, created_at)
    SELECT ?, ?, ?, '', 'active', 'early_access', ?, ?
    WHERE (SELECT COUNT(*) FROM members WHERE membership_source = 'early_access') < ?
      AND NOT EXISTS (SELECT 1 FROM members WHERE email = ?)`)
    .bind(`early-${crypto.randomUUID()}`, email, displayName.trim() || email.split('@')[0], now, now, EARLY_ACCESS_LIMIT, email)
    .run();
  return result.meta.changes > 0 ? { email } : null;
}

/** 本人認証後の登録。通常登録だけ即時利用にし、例会の参加確認は維持する。 */
export async function registerDirectMember(rawEmail: string, displayName: string, activate = false, materialConsent?:{version:string;at:string}) {
  await ensureDatabase();
  const email = normalizeAuthEmail(rawEmail);
  if (!email) return null;

  const now = new Date().toISOString();
  const result = await env.DB.prepare(`INSERT INTO members
    (id, email, display_name, venue, membership_status, membership_source, activated_at, created_at, feature_material_consent_version, feature_material_consent_at)
    SELECT ?, ?, ?, '', ?, 'lp_signup', ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM members WHERE email = ?)`)
    .bind(`signup-${crypto.randomUUID()}`, email, displayName.trim() || email.split('@')[0], activate ? 'active' : 'invited', activate ? now : '', now, materialConsent?.version||'', materialConsent?.at||'', email)
    .run();
  return result.meta.changes > 0 ? { email } : null;
}

export async function registerInvitedMember(rawEmail: string, displayName: string, code: string, materialConsent?:{version:string;at:string}) {
  await ensureDatabase();
  const email = rawEmail.trim().toLowerCase();
  const inviter = await findInviterByCode(code);
  if (!email || !inviter) return null;

  const existing = await env.DB.prepare('SELECT id, invited_by AS invitedBy FROM members WHERE email = ?')
    .bind(email).first<{ id: string; invitedBy: string }>();
  if (existing) {
    // すでに会員なら紹介は付けない。既存会員の付け替えを防ぐ。
    return { alreadyMember: true, inviterName: inviter.displayName };
  }

  const now = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO members (id, email, display_name, venue, membership_status, invited_by, activated_at, created_at, feature_material_consent_version, feature_material_consent_at)
    VALUES (?, ?, ?, '', 'active', ?, ?, ?, ?, ?)`)
    .bind(`invited-${crypto.randomUUID()}`, email, displayName.trim() || email.split('@')[0], inviter.id, now, now, materialConsent?.version||'', materialConsent?.at||'').run();
  return { alreadyMember: false, inviterName: inviter.displayName };
}

/**
 * 紹介の資格を判定して、無料月を確定させる。何度呼んでも同じ結果になる。
 * - `activated_at` が空の利用中会員には、気づいた時点の日付を入れる（運営が手で入れてもよい）
 * - 利用中かつ `REFERRAL_QUALIFY_DAYS` 日を超えた招待者ぶんだけ確定する
 * - 年の上限を超えたぶんは `capped` として記録し、無料月にはしない
 *
 * `REFERRAL_FREE_MONTHS` が false のあいだは、`activated_at` を埋めるところまでで止める。
 * 「いつから使っているか」はランクや案内でも使うので、そこだけは続ける。
 */
async function reconcileReferralCredits(inviterId: string) {
  const now = new Date();
  const nowIso = now.toISOString();
  await env.DB.prepare(`UPDATE members SET activated_at = ? WHERE membership_status = 'active' AND activated_at = ''`)
    .bind(nowIso).run();
  if (!REFERRAL_FREE_MONTHS) return;

  // 1. 資格を満たした招待は、まず「順番待ち」として記録する。ここで枠の判定はしない。
  const qualifiedBefore = new Date(now.getTime() - REFERRAL_QUALIFY_DAYS * 86400000).toISOString();
  const pending = await env.DB.prepare(`SELECT m.id
    FROM members m
    LEFT JOIN referral_credits c ON c.invitee_id = m.id
    WHERE m.invited_by = ? AND m.membership_status = 'active' AND m.activated_at != '' AND m.activated_at <= ?
      AND c.id IS NULL
    ORDER BY m.activated_at`).bind(inviterId, qualifiedBefore).all<{ id: string }>();
  if (pending.results.length) {
    await env.DB.batch(pending.results.map(({ id }) =>
      env.DB.prepare(`INSERT OR IGNORE INTO referral_credits (id, inviter_id, invitee_id, status, earned_at, created_at)
        VALUES (?, ?, ?, 'waiting', '', ?)`).bind(crypto.randomUUID(), inviterId, id, nowIso)));
  }

  // 2. 通算の上限に余りがあれば、古い順番待ちから確定させる。使い切ったらそこまで。
  const earnedRow = await env.DB.prepare(`SELECT COUNT(*) AS count FROM referral_credits
    WHERE inviter_id = ? AND status = 'earned'`).bind(inviterId).first<{ count: number }>();
  const free = REFERRAL_CAP_TOTAL - Number(earnedRow?.count ?? 0);
  if (free <= 0) return;

  const waiting = await env.DB.prepare(`SELECT id FROM referral_credits
    WHERE inviter_id = ? AND status = 'waiting' ORDER BY created_at LIMIT ?`)
    .bind(inviterId, free).all<{ id: string }>();
  if (!waiting.results.length) return;

  await env.DB.batch(waiting.results.map(({ id }) =>
    env.DB.prepare("UPDATE referral_credits SET status = 'earned', earned_at = ? WHERE id = ?").bind(nowIso, id)));

  // 3. 無料会員には、その場で有料機能を1ヶ月ぶん開ける。試してもらうのがいちばんの入口になる。
  //    有料会員のぶんは請求で引くので、ここでは何もしない（applied_month が空のまま運営が使う）。
  if (!hasPaidContract(await getPlanState(inviterId))) {
    for (let index = 0; index < waiting.results.length; index += 1) await grantProMonth(inviterId);
    await env.DB.prepare(`UPDATE referral_credits SET applied_month = ?
      WHERE inviter_id = ? AND status = 'earned' AND applied_month = ''`)
      .bind(nowIso.slice(0, 7), inviterId).run();
  }
}

/**
 * 招待の資格判定と、特典プランの付与をその場で走らせる。
 * 何度呼んでも結果は同じ。運営の手作業は要らない。
 *
 * 招待画面を開かない会員も取りこぼさないように、「いま何が使えるか」を
 * 聞かれるところ（/api/entitlements）からも呼んでいる。
 */
export async function syncReferralBenefits(memberId: string) {
  await ensureDatabase();
  await reconcileReferralCredits(memberId);
}

export async function getReferralSummary(memberId: string): Promise<ReferralSummary> {
  await ensureDatabase();
  const code = await getOrCreateInviteCode(memberId);
  await reconcileReferralCredits(memberId);

  const qualifiedBefore = new Date(Date.now() - REFERRAL_QUALIFY_DAYS * 86400000).toISOString();
  const counts = await env.DB.prepare(`SELECT
      COUNT(*) AS invitedCount,
      SUM(CASE WHEN membership_status NOT IN ('active', 'past_due') THEN 1 ELSE 0 END) AS waitingCount,
      SUM(CASE WHEN membership_status = 'active' THEN 1 ELSE 0 END) AS activeCount,
      SUM(CASE WHEN membership_status = 'active' AND (activated_at = '' OR activated_at > ?) THEN 1 ELSE 0 END) AS qualifyingCount
    FROM members WHERE invited_by = ?`).bind(qualifiedBefore, memberId).first<Record<string, number>>();

  const credits = await env.DB.prepare(`SELECT
      SUM(CASE WHEN status = 'earned' THEN 1 ELSE 0 END) AS earnedMonths,
      SUM(CASE WHEN status IN ('waiting', 'capped') THEN 1 ELSE 0 END) AS waitingCredits,
      SUM(CASE WHEN status = 'earned' AND applied_month != '' THEN 1 ELSE 0 END) AS appliedMonths
    FROM referral_credits WHERE inviter_id = ?`).bind(memberId).first<Record<string, number>>();

  const earnedTotal = Number(credits?.earnedMonths ?? 0);
  return {
    code,
    invitedCount: Number(counts?.invitedCount ?? 0),
    waitingCount: Number(counts?.waitingCount ?? 0),
    activeCount: Number(counts?.activeCount ?? 0),
    qualifyingCount: Number(counts?.qualifyingCount ?? 0),
    earnedMonths: Number(credits?.earnedMonths ?? 0),
    waitingCredits: Number(credits?.waitingCredits ?? 0),
    appliedMonths: Number(credits?.appliedMonths ?? 0),
    remaining: Math.max(0, REFERRAL_CAP_TOTAL - earnedTotal),
    capTotal: REFERRAL_CAP_TOTAL,
    qualifyDays: REFERRAL_QUALIFY_DAYS,
    freeMonths: REFERRAL_FREE_MONTHS,
  };
}
// --- 会員紹介（招待）ここまで -------------------------------------------------
