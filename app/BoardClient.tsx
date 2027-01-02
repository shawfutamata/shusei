'use client';

import { scrollBoardToTop,watchBoardViewport } from './board-viewport';
import { requestLinkUrl, requestLinkPath } from './request-link';
import LineConnectionCard from './LineConnectionCard';
import ProfileDesignEditor, { ProfileDesignBackdrop } from './ProfileDesignEditor';
import { defaultProfileDesign, themeColor } from './profile-design';
import FollowNotifications, { FollowNoticeBell, clearBrowserPush } from './FollowNotifications';
import { AccountDeletionPanel, BlockedMembersPanel, MemberSafetyActions } from './SafetyActions';
import RequestKeywordField, { addRequestKeywords } from './RequestKeywordField';
import { ChangeEvent, CSSProperties, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import IndustryPicker from './IndustryPicker';
import { workIntentFor, workIntentKeys, workIntentOptions, type WorkIntent } from './work-intent';
import RecommendationKeywordSettings from './RecommendationKeywordSettings';
import RecommendationSettingsDialog from './RecommendationSettingsDialog';
import ReferralConsultationDisclosure from './ReferralConsultationDisclosure';
import { emptyRecommendationKeywords, matchingRecommendationKeyword, type RecommendationKeywords } from './recommendation-keywords';
import { HomeBoardTabs, isHomeBoardTab, panelProps, type HomeBoardTab } from './HomeBoardTabs';
import ReferralBenefits from './ReferralBenefits';
import Cropper, { type Area } from 'react-easy-crop';
import type { AdSlot, BoardRequest, MatchingSurvey, MemberCard, MemberProfile, MemberStats, MessageThread, RecommendedMember, ReferralSummary } from '@/db/data';
import ReceivedIntroductions from './ReceivedIntroductions';
import IntroductionChat from './IntroductionChat';
import FacebookLink from './FacebookLink';
import { COMPANY_PR_MAX, areaMatchesPrefecture, areaMatchesRegion, prefectures, regions, requestAreaOptions, revenueBands, type Prefecture } from './profile-options';
import { getIndustryGroup, industryGroups, industryIconPaths, matchesIndustry } from './industry-options';
import { hasIndustryControlCharacter, industryKeywordMatches, normalizeIndustryKeyword } from './industry-keywords';
import { isRecruiting, isUnlimitedListingDeadline, listingCardStatusLabel, listingDeadlineLabel, recruitmentStatusLabel } from './listing-deadline';
import { matchesRequestKeyword, scoreRequestKeyword } from './board-search';
import { messagePinStorageKey, orderMessageThreads, readMessagePins, toggleMessagePin } from './message-pins';
import { budgetBandLabel, budgetBands } from './budget-options';
import { UNLIMITED, can, plans, type BillingCycle, type Feature, type Plan } from './entitlements';
import { feedbackCategories } from './feedback-options';
import { requestPostingRule, requestReportReasons } from './request-policy';
import { adsFreeNow, campaignRunning, campaignUntilLabel, freeCampaign } from './campaign';
import { gachaDateLabel } from './gacha';
import type { GachaView } from './gacha-view';
import { adDailyPrice, adTotalPrice, newChatLimit, planCatalog, planPerMonthNote, planPostLimit, planPrice } from './plan-catalog';
import RankCrest, { CrownMark } from './RankCrest';
import LegalLinks from './LegalLinks';
import Tutorial from './Tutorial';
import { entryPrompt } from './entry-prompt';
import HomeScreenInstallGuide, { canOfferHomeScreenGuide } from './HomeScreenInstallGuide';
import { takeSignupHomeInstallMarker } from './signup-home-install';
import { OfferIcon, PostsIcon } from './MyPageIcons';
import type { BillingRecord } from './stripe';
import PerkIcon from './PerkIcon';
import { AD_MIN_DAYS, AD_ROTATE_MS, DEFAULT_PLACEMENT, adPlacements, adSlotRemainLabel, placementName, placementSlots } from './ad-options';
import { EXTEND_DAYS, PHOTO_LIMIT_TOP, canExtendRequest, canFilterByBudget, canPostVideo, descriptionLimit, notifyIndustryLimit, photoLimit, rankNames, rankPerks, rankThresholds } from './rank-perks';
import { memberNoLabel, serviceName } from './brand';
import BrandMark from './BrandMark';
import { VIDEO_MAX_SECONDS, compressVideo } from './compress-video';
import { detailImage, listThumbnail } from './resize-image';
import AdAnalytics, { formatRange } from './AdAnalytics';
import LinkifiedText, { AdLinkifiedText } from './LinkifiedText';
import { adDescriptionPreview } from './http-url-text';
import type { AdDay } from '@/db/data';

import AdBanner from './AdBanner';
import NeedPhotoViewer from './NeedPhotoViewer';
import useBannerSwipe from './useBannerSwipe';
import SocialFeed, { FeedNavIcon, MemberBlogPanel, SocialFollowButton, SocialFeaturesShelf, SocialSpeedDial, type SocialView } from './SocialFeed';

const categoryGuide = workIntentKeys.map((key) => ({ key, ...workIntentOptions[key] }));
const workBadge = (value: unknown) => workIntentOptions[workIntentFor(value)];

/**
 * 画面に出す予算。**帯が主で、自由記入は補足。**
 * 帯を決めていない古い投稿は、自由記入だけを出す。
 */
function budgetText(need: { budgetBand: string; budgetLabel: string }) {
  const band = budgetBandLabel(need.budgetBand);
  if (band && need.budgetLabel) return `${band}（${need.budgetLabel}）`;
  return band || need.budgetLabel || '応相談';
}

const adSeenStorageKey = 'tasuki-ad-seen-v1';

/**
 * エリアの絞り込みに当てはまるか。
 *
 * 見るのは**案件の希望エリア**。決めていない投稿は、投稿した人の
 * 活動エリアで代わりに見る。「どこの人が出しているか」で探せるようにするため。
 */
function matchesArea(item: BoardRequest, filter: string) {
  if (filter === 'all') return true;
  const area = item.area || item.authorBusinessArea;
  if (filter.startsWith('pref:')) return areaMatchesPrefecture(area, filter.slice(5));
  if (filter.startsWith('region:')) return areaMatchesRegion(area, filter.slice(7));
  // 前は地方の名前をそのまま値にしていた。古い指定でも動くようにしておく。
  return areaMatchesRegion(area, filter);
}

/**
 * 並びを毎回入れ替える。出稿した人へ順番が均等に回るようにするため。
 *
 * **最初の描画では使わないこと。** サーバーで作ったHTMLと、ブラウザで
 * 組み直したHTMLの並びが違ってしまい、Reactが「合わない」と言って
 * 画面を丸ごと作り直す（hydration mismatch）。画面が出たあと（mounted）に
 * だけ入れ替える。
 */
function shuffle<T>(items: T[]) {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(Math.random() * (index + 1));
    [list[index], list[pick]] = [list[pick], list[index]];
  }
  return list;
}

/** 成果の数え上げ。落ちても画面は止めない（数字が1件抜けるだけ）。 */
function trackAd(payload: { views?: string[]; clicks?: string[] }) {
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon?.('/api/ads/track', new Blob([body], { type: 'application/json' }))) return;
  } catch { /* sendBeaconが使えない環境ではfetchで送る */ }
  fetch('/api/ads/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

/**
 * その日にガチャを自動で開いたか。**中身は日本時間の日付だけ。**
 * 名前を変えると、全員がもう一度その日に自動で開かれる。
 */
// ガチャはWebの会員画面では休止中。券・履歴とサーバーの処理は維持する。
const SHOW_MEMBER_GACHA = false;
const GACHA_SEEN_KEY = 'tasuki-gacha-auto-open-v1';

/**
 * 舞台に散らす紙吹雪。**位置も色も決め打ちにする。**
 * 毎回でたらめに置くと、開き直すたびに別の絵になり、サーバーで作った
 * HTMLとも食い違う（hydration mismatch）。
 */
const GACHA_CONFETTI = [
  { left: '6%', color: '#f0731f', delay: '0s' },
  { left: '14%', color: '#1478d6', delay: '.14s' },
  { left: '23%', color: '#ffc53d', delay: '.28s' },
  { left: '31%', color: '#12a06a', delay: '.06s' },
  { left: '42%', color: '#e0384f', delay: '.34s' },
  { left: '52%', color: '#1478d6', delay: '.2s' },
  { left: '61%', color: '#ffc53d', delay: '.4s' },
  { left: '69%', color: '#12a06a', delay: '.1s' },
  { left: '78%', color: '#f0731f', delay: '.3s' },
  { left: '86%', color: '#1478d6', delay: '.44s' },
  { left: '93%', color: '#e0384f', delay: '.18s' },
  { left: '36%', color: '#ffc53d', delay: '.5s' },
];
/** 回っているときの速さ（1秒あたりの度数）。2周ちょっと。 */
const WHEEL_SPEED = 900;
/** 押してから STOP を出せるようになるまで（ミリ秒）。回した手ごたえのぶん。 */
const WHEEL_MIN_SPIN = 900;
/**
 * STOP が押されなくても止まるまで（ミリ秒）。**回りっぱなしにしない。**
 * 止まるまでの動きを足すと、押さずに見ているだけでも8秒ほどで結果が出る。
 */
const WHEEL_AUTO_STOP = 5000;
/** 止めるときに回す周回数と、かける時間。 */
const WHEEL_LAND_TURNS = 4;
const WHEEL_LAND_MS = 2600;

/**
 * ルーレット盤の1コマぶんの形。**上（12時）から時計回り**に数える。
 * 中心が (0,0)、外周が半径 `radius` の扇形。
 */
function wheelSlice(index: number, count: number, radius: number) {
  const span = (Math.PI * 2) / count;
  const from = index * span;
  const to = (index + 1) * span;
  // 12時を0度にして時計回り。画面のy軸は下向きなので、縦だけ符号を返す。
  const x0 = radius * Math.sin(from), y0 = -radius * Math.cos(from);
  const x1 = radius * Math.sin(to), y1 = -radius * Math.cos(to);
  return `M0 0L${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
}

/** 盤の何もかもが止まる設定か（動きを減らす端末）。 */
function stillWanted() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

// v1 was shared by all accounts on a device and could contain seeded, unviewed requests.
function requestHistoryKey(memberId: string) { return `give-hub-request-history-v2:${memberId}`; }

function readViewedRequestIds(value: string | null) {
  try {
    const parsed: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === 'string' && id !== ''))].slice(0, 12) : [];
  } catch { return []; }
}
const favoriteStorageKey = 'give-hub-request-favorites-v1';

/** /api/ads が返すもの。金額は含まない（画面が plan-catalog から出す）。 */
type AdCalendarDay = { date: string; remaining: number };
type AdOffer = {
  ready: boolean; eligible: boolean; level: number; rank: string;
  titleMax: number; descriptionMax: number;
  /** ランクによる広告の割引率（0〜1）。0なら割引なし。 */
  discountRate: number;
  maxDays: number; daysAhead: number;
  /** 出せる場所。バナーと仕事の掲示板の上位。 */
  placements: { key: string; name: string; where: string; detail: string; fit: string; slots: number }[];
  /** 空きは場所ごとに違うので、場所をキーにして持つ。 */
  calendars: Record<string, AdCalendarDay[]>;
  slots: AdSlot[];
  /** 手持ちの無料券。1枚＝1行。 */
  gifts: AdGift[];
};

type AdExtendPreview = {
  id: string; startDate: string; endDate: string; placement: string;
  canExtend: boolean; reason: string; extraDaysMax: number; extraFrom: string;
  days: AdCalendarDay[];
};

/**
 * ガチャで当たった広告の無料券。
 * `state` はサーバーが決める（同じ判定を画面でもう一度書くと、必ず食い違う）。
 */
type AdGift = {
  id: string;
  /** 当たったときの日数。 */
  days: number;
  /** まだ使える日数。 */
  daysLeft: number;
  /** 申し込み中の広告に取り置かれている日数。 */
  heldDays: number;
  expiresOn: string;
  createdAt: string;
  /** open＝使える／held＝申し込み中／expired＝期限切れ／used＝使い切り */
  state: string;
};

/** 出稿する人が入れる内容。画像は送る前の状態で持っておく。 */
type AdDraft = { title: string; description: string; linkUrl: string; image: File | null; imagePreview: string };
const emptyAdDraft: AdDraft = { title: '', description: '', linkUrl: '', image: null, imagePreview: '' };

/**
 * 無料券がいまどうなっているか。**呼び名はここだけで決める。**
 * どの状態かの判定はサーバー（listAdGifts）がしているので、ここは名前だけ。
 */
const giftStates: Record<string, { label: string; tone: string }> = {
  open: { label: '使えます', tone: 'open' },
  held: { label: 'お申し込み中', tone: 'held' },
  expired: { label: '期限切れ', tone: 'expired' },
  used: { label: '使用済み', tone: 'used' },
};
function giftState(state: string) {
  return giftStates[state] ?? giftStates.used;
}

/** その枠がいまどういう状態か。掲載前・掲載中・終わった、を1か所で決める。
 * 終わった枠も内容は直せる。空き枠があれば延長（再掲載）もできる。停止と削除はどちらも不可。 */
function adState(ad: AdSlot) {
  const now = new Date().toISOString().slice(0, 10);
  if (ad.status === 'stopped') return { label: '掲載停止中', tone: 'stopped', editable: false, extendable: false };
  if (ad.endDate && ad.endDate < now) return { label: '掲載終了', tone: 'past', editable: true, extendable: true };
  if (ad.startDate > now) return { label: '掲載予定', tone: 'soon', editable: true, extendable: true };
  return { label: ad.title ? '掲載中' : '内容が未入力', tone: ad.title ? 'live' : 'todo', editable: true, extendable: true };
}

const endedAdEditNote = '掲載は終わっています。タイトルや説明文などの内容は編集できます。空き枠があれば、掲載期間を延ばして再掲載できます。内容を保存しただけでは、掲載は再開しません。';


/** 日付をずらす。YYYY-MM-DD のまま扱う（サーバー側と同じ数え方）。 */
function shiftDate(date: string, days: number) {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

function adToday() {
  return new Date().toISOString().slice(0, 10);
}

function extendFromDate(ad: AdSlot, preview?: AdExtendPreview | null) {
  if (preview?.extraFrom) return preview.extraFrom;
  const now = adToday();
  if (ad.endDate && ad.endDate < now) return now;
  return ad.endDate ? shiftDate(ad.endDate, 1) : now;
}

function extendNewEndDate(ad: AdSlot, extraDays: number, preview?: AdExtendPreview | null) {
  return shiftDate(extendFromDate(ad, preview), Math.max(1, extraDays) - 1);
}

function extendRangeStart(ad: AdSlot, preview?: AdExtendPreview | null) {
  if (ad.endDate && ad.endDate < adToday()) return extendFromDate(ad, preview);
  return ad.startDate;
}

function inclusiveDays(start: string, end: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0;
  return Math.round((to - from) / 86400000) + 1;
}

const weekdayNames = ['日', '月', '火', '水', '木', '金', '土'];
function weekdayOf(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** 下のメニューの「マイページ」の中で行き来する画面。 */
type MyTab = HomeBoardTab | 'feed' | 'notifications' | 'profile-design' | 'search' | 'messages' | 'mypage' | 'settings' | 'profile' | 'posts' | 'offers' | 'plan' | 'invite' | 'receipts' | 'feedback' | 'blocks' | 'delete';

/** マイページの「自分の投稿」に出す1件。掲示板の一覧とは別に読む。 */
type MyRequest = {
  id: string; category: string; workIntent?: WorkIntent; title: string; description: string; budgetLabel: string; budgetBand: string;
  area: string; industryTags: string[]; keywords: string[]; deadline: string; status: string; createdAt: string;
  extendedAt: string; introCount: number; offerCount: number; referralCount: number;
  thumbUrl: string; imageCount: number; hasVideo: boolean;
};

export default function BoardClient({ initialRequests, initialStats, initialAds, userName, adReturn = '', adReturnId = '', initialTab, initialFeatureId = '', initialMemberId = '', initialPost = false, initialRequest = null, initialRequestUnavailable = false, dashboardHref }: { dashboardHref?: string; initialRequests: BoardRequest[]; initialStats: MemberStats; initialAds: AdSlot[]; userName: string; canManageMeetings?:boolean; adReturn?: string; adReturnId?: string; initialTab?: MyTab; initialFeatureId?:string; initialMemberId?: string; initialPost?: boolean; initialRequest?: BoardRequest | null; initialRequestUnavailable?: boolean }) {
  const [requests, setRequests] = useState(initialRequests);
  const [stats, setStats] = useState(initialStats);
  const [recommendationKeywordState, setRecommendationKeywordState] = useState<
    { memberId: string; keywords: RecommendationKeywords } | { memberId: string; failed: true } | null
  >(null);
  const [recommendationKeywordAttempt, setRecommendationKeywordAttempt] = useState(0);
  const keywordState = recommendationKeywordState?.memberId === stats.memberId ? recommendationKeywordState : null;
  const savedRecommendationKeywords = keywordState && 'keywords' in keywordState ? keywordState.keywords : null;
  const recommendationKeywords = savedRecommendationKeywords ?? emptyRecommendationKeywords;
  const hasRecommendationKeywords = Boolean(recommendationKeywords.collaboration.length || recommendationKeywords.customer.length);
  const hasRecommendationFilters = Boolean(stats.notifyIndustries.length || hasRecommendationKeywords);
  useEffect(() => {
    const controller = new AbortController();
    const memberId = stats.memberId;
    fetch('/api/recommendation-keywords', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error('keyword_settings_unavailable');
        const { keywords } = await response.json() as { keywords: RecommendationKeywords };
        if (!controller.signal.aborted) setRecommendationKeywordState({ memberId, keywords });
      }).catch(() => {
        if (!controller.signal.aborted) setRecommendationKeywordState({ memberId, failed: true });
      });
    return () => controller.abort();
  }, [stats.memberId, recommendationKeywordAttempt]);

  const [ads, setAds] = useState(initialAds);
  const [filter, setFilter] = useState<'all' | WorkIntent>('all');
  /** 予算の帯での絞り込み。会社の年商ではなく、その案件にいくら出せるかで見る。 */
  const [budgetFilter, setBudgetFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  /** 探すページのタブ。仕事を探すか、人を探すか。 */
  const [messageSearch,setMessageSearch]=useState('');
  const [messageUnreadOnly,setMessageUnreadOnly]=useState(false);
  const [searchMode, setSearchMode] = useState<'requests' | 'members'>('requests');
  const [members, setMembers] = useState<MemberCard[] | null>(null);
  const [memberRecommendations, setMemberRecommendations] = useState<
    { key: string; status: 'ready'; configured: boolean; members: RecommendedMember[] }
    | { key: string; status: 'error' } | null>(null);
  const [memberRecommendationRetry, setMemberRecommendationRetry] = useState(0);
  const memberRecommendationKey = JSON.stringify([stats.memberId, stats.notifyIndustries, memberRecommendationRetry]);
  const [memberKeyword, setMemberKeyword] = useState('');
  const [requestKeyword, setRequestKeyword] = useState('');
  const [memberIndustry, setMemberIndustry] = useState('all');
  const [memberPrefecture, setMemberPrefecture] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [industryFilter, setIndustryFilter] = useState('all');
  // 'mypage' はランク・プラン・招待・広告。'profile' は入力するプロフィール設定。
  // 写真は任意。出稿枠を買って戻ってきた人は、
  // 入稿できるマイページから始める。
  const [activeTab, setActiveTab] = useState<MyTab>(
    initialTab ?? (adReturn === 'done' ? 'mypage' : 'home'));
  const [socialView, setSocialView] = useState<SocialView>(initialFeatureId?{kind:'feature',id:initialFeatureId}:{kind:'all'});
  const [memberProfileTab, setMemberProfileTab] = useState<'overview'|'blog'>('overview');
  const [myRequests, setMyRequests] = useState<MyRequest[]>([]);
  /** 編集中の投稿。null なら新規投稿。投稿のモーダルを両方で使い回す。 */
  const [meetingDraft,setMeetingDraft]=useState('');
  const [editingRequest, setEditingRequest] = useState<MyRequest | null>(null);
  const [deletingRequest, setDeletingRequest] = useState<MyRequest | null>(null);
  const [receipts, setReceipts] = useState<BillingRecord[] | null>(null);
  const [introCounts, setIntroCounts] = useState({ received: 0, sent: 0 });
  /** 個別メッセージの一覧と、まだ読んでいない通数。下のメニューの数字に使う。 */
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [threadsLoading, setThreadsLoading] = useState(true);
  /** メッセージの一覧から開いたやり取り。ここで直に読み書きする。 */
  const [openChat, setOpenChat] = useState<MessageThread | null>(null);
  const resumeThreadRef = useRef(false);
  /** 一覧から消そうとしているやり取り。消す前に必ず一度確かめる。 */
  const [hidingThread, setHidingThread] = useState<MessageThread | null>(null);
  const [messagePins, setMessagePins] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return readMessagePins(localStorage.getItem(messagePinStorageKey(initialStats.memberId))); }
    catch { return []; }
  });
  const [industryDraft, setIndustryDraft] = useState({ industries: '', notifyIndustries: '' });
  const [industryDraftError, setIndustryDraftError] = useState({ industries: '', notifyIndustries: '' });
  /**
   * 投稿の「詳しく書く」を開いているか。**既定は閉じたまま。**
   * 必須はカテゴリとタイトルだけで、残りは書きたい人だけが開く。
   * 直すときは、すでに書いてあるものが隠れないように開いて出す。
   */
  const [requestDetail, setRequestDetail] = useState(false);
  /** プロフィール設定を開いたとき、どの欄まで送るか。空なら先頭のまま。 */
  const [profileFocus, setProfileFocus] = useState('');
  /** お支払いの情報を読み込めなかったか。「準備中」と混ぜないための印。 */
  const [referralFailed, setReferralFailed] = useState(false);
  /** 中身を見せていない（＝プランが足りない）届いたオファーの数。 */
  const [lockedIntros, setLockedIntros] = useState(0);
  /** プランの案内は1回で足りる。開くたびに出すと、ただの邪魔になる。 */
  const upgradeShown = useRef(false);
  /** 自分の投稿ページの絞り込み。件数が増えたときに探せるように。 */
  const [postFilter, setPostFilter] = useState<'all' | 'open' | 'closed'>('all');
  /** 自分の投稿で、掲示板と広告のどちらを見ているか。 */
  const [postKind, setPostKind] = useState<'request' | 'ad'>('request');
  /** これまでに出した広告。開いたときに一度だけ読む（枠を買う画面とは別のもの）。 */
  const [adHistory, setAdHistory] = useState<AdSlot[] | null>(null);
  /** 取り下げようとしている広告。**戻せない**ので、必ず一度確かめる。 */
  const [withdrawingAd, setWithdrawingAd] = useState<AdSlot | null>(null);
  const [deletingAd, setDeletingAd] = useState<AdSlot | null>(null);
  const [postMenu, setPostMenu] = useState<{ kind: 'request' | 'ad'; id: string } | null>(null);
  const [drafts, setDrafts] = useState<{ id: string; kind: 'request' | 'ad'; payload: Record<string, unknown>; updatedAt: string }[]>([]);
  const [requestDraftId, setRequestDraftId] = useState('');
  const [requestDraftPayload, setRequestDraftPayload] = useState<Record<string, unknown> | null>(null);
  const [adDraftId, setAdDraftId] = useState('');
  const [messageMenu, setMessageMenu] = useState<MessageThread | null>(null);
  /** きょうの日付。期限を過ぎた投稿に印を付けるのに使う。 */
  const today = new Date().toISOString().slice(0, 10);
  const introBoxNote = introCounts.received || introCounts.sent
    ? `届いた ${introCounts.received}件・出した ${introCounts.sent}件`
    : 'まだオファーのやり取りはありません';
  /** 募集中＝終了しておらず、期限も過ぎていないもの。 */
  const isPostOpen = useCallback((item: MyRequest) => isRecruiting(item, today), [today]);
  const openPostCount = useMemo(() => myRequests.filter(isPostOpen).length, [myRequests, isPostOpen]);
  const shownPosts = useMemo(() => myRequests.filter((item) =>
    postFilter === 'all' ? true : postFilter === 'open' ? isPostOpen(item) : !isPostOpen(item)),
  [myRequests, postFilter, isPostOpen]);
  /** ダッシュボードの数字。届いたオファーとリファラルの合計。 */
  const postTotals = useMemo(() => myRequests.reduce((sum, item) => ({
    intro: sum.intro + item.introCount, comment: sum.comment + item.referralCount,
  }), { intro: 0, comment: 0 }), [myRequests]);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [homeVisibleCount, setHomeVisibleCount] = useState(8);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [viewedHistory, setViewedHistory] = useState<{ key: string; ids: string[] } | null>(null);
  const historyStorageKey = requestHistoryKey(stats.memberId);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [localListsReady, setLocalListsReady] = useState(false);
  // 画面に出す名前は stats を見る。プロフィールで変えた直後に、再読込しなくても変わるように。
  const shownName = stats.displayName || userName;
  const [profileName, setProfileName] = useState(initialStats.displayName || userName);
  const [profileNameKana, setProfileNameKana] = useState(initialStats.nameKana);
  const [profileCompany, setProfileCompany] = useState(initialStats.company);
  const [profilePosition, setProfilePosition] = useState(initialStats.positionTitle);
  const [profileCompanyKana, setProfileCompanyKana] = useState(initialStats.companyKana);
  const [profileArea, setProfileArea] = useState(prefectures.includes(initialStats.businessArea as Prefecture) ? initialStats.businessArea : '');
  const [profileIndustries, setProfileIndustries] = useState(initialStats.industries);
  const [profileNotifyIndustries, setProfileNotifyIndustries] = useState(initialStats.notifyIndustries);
  const [profileRevenue, setProfileRevenue] = useState(initialStats.annualRevenueBand);
  const [profileFacebook, setProfileFacebook] = useState(initialStats.facebookUrl);
  /** 自社のPR。プロフィールを開いた相手が読む。 */
  const [profileCompanyPr, setProfileCompanyPr] = useState(initialStats.companyPr);
  const [requestIndustries, setRequestIndustries] = useState<string[]>([]);
  const [requestIndustryGroup, setRequestIndustryGroup] = useState('IT・システム');
  const [requestKeywords, setRequestKeywords] = useState<string[]>([]);
  const [requestKeywordDraft, setRequestKeywordDraft] = useState('');
  const [requestKeywordError, setRequestKeywordError] = useState('');
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(initialStats.avatarUrl);
  const [detailPhoto, setDetailPhoto] = useState('');
  const [cropSource, setCropSource] = useState('');
  const [cropFileName, setCropFileName] = useState('profile.jpg');
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [cropping, setCropping] = useState(false);
  /** 選んだ写真が端末で読めるか確かめているあいだ。大きい写真だと少し待つ。 */
  const [photoChecking, setPhotoChecking] = useState(false);
  const [modal, setModal] = useState<'request' | 'intro' | 'detail' | 'report' | 'thread' | 'responses' | 'ads' | 'perks' | 'categories' | 'upgrade' | 'adDetail' | 'member' | 'gacha' | 'welcomePost' | 'welcomeConsult' | 'keywordSettings' | null>(initialRequest ? 'detail' : initialMemberId ? 'member' : initialPost ? 'request' : null);
  /**
   * オファーの種類。**知り合いの紹介は無料、自社で請け負う（受注）は有料。**
   * 画面はここで出し分けるだけで、実際に止めているのは `createIntroduction()`。
   */
  const [offerKind, setOfferKind] = useState<'referral' | 'self'>('referral');
  /** オファーの宛先が広告のとき、その広告。案件宛のときは null。 */
  const [offerAd, setOfferAd] = useState<AdSlot | null>(null);
  /** バナーを押して開いた広告。中身をひととおり見せてから、下でオファーへ。 */
  const [adDetail, setAdDetail] = useState<AdSlot | null>(null);
  /** 開いている会員のプロフィール。読み込み中は null のまま。 */
  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(null);
  const [memberLoading, setMemberLoading] = useState(!!initialMemberId);
  /** 初めて来た人への案内。出したかどうかは端末側に持つ（app/Tutorial.tsx）。 */
  const [tutorial, setTutorial] = useState(false);
  const [registrationProfilePending, setRegistrationProfilePending] = useState(initialTab === 'profile' && !initialStats.company.trim());
  const [homeScreenGuide, setHomeScreenGuide] = useState<'profile' | 'welcome' | null>(null);
  /** 投稿したあと、そのまま広告の申し込みへ進むか。新規の投稿のときだけ聞く。 */
  const [postAsAd, setPostAsAd] = useState(false);
  /** プラン案内に出す一言。断られた理由をそのまま見せるため、空なら既定の文。 */
  const [upgradeNote, setUpgradeNote] = useState('');
  const [selected, setSelected] = useState<BoardRequest | null>(initialRequest);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(initialRequestUnavailable ? 'この案件は募集を終了したか、現在は表示できません。' : '');
  useEffect(() => {
    if (!initialRequestUnavailable) return;
    const id = window.setTimeout(() => setToast(''), 5500);
    return () => window.clearTimeout(id);
  }, [initialRequestUnavailable]);
  const [requestPhotos, setRequestPhotos] = useState<File[]>([]);
  // 動画は1本まで。選んだ時点で端末側で縮めるので、進み具合を持っておく。
  const [requestVideo, setRequestVideo] = useState<File | null>(null);
  const [requestVideoPreview, setRequestVideoPreview] = useState('');
  const [videoProgress, setVideoProgress] = useState(-1);
  const [requestPhotoPreviews, setRequestPhotoPreviews] = useState<string[]>([]);
  const [planCycle, setPlanCycle] = useState<BillingCycle>('month');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [surveys, setSurveys] = useState<MatchingSurvey[] | null>(null);
  const [surveyIndustries, setSurveyIndustries] = useState<string[]>([]);
  const [surveyIndustryGroup, setSurveyIndustryGroup] = useState('IT・システム');
  const [reportSent, setReportSent] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [referral, setReferral] = useState<(ReferralSummary & { url: string; billing?: { ready: boolean; yearly: boolean; hasCustomer: boolean; cycle: BillingCycle; creditedYen: number; creditPerReferralYen: number } }) | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [adInfo, setAdInfo] = useState<AdOffer | null>(null);
  const [editingAd, setEditingAd] = useState('');
  const [extendingAd, setExtendingAd] = useState('');
  const [extendDays, setExtendDays] = useState(1);
  const [extendPreview, setExtendPreview] = useState<AdExtendPreview | null>(null);
  const [adFileName, setAdFileName] = useState('');
  const [adDraft, setAdDraft] = useState<AdDraft>(emptyAdDraft);
  // 出す流れは3つの手順に分ける。1画面に全部出すと、どこまでやったか分からなくなる。
  const [adFlow, setAdFlow] = useState(false);
  const [adStep, setAdStep] = useState(0);
  /** 広告の無料ガチャ。読めていないうちは null。 */
  /**
   * 画面がブラウザ側で立ち上がったか。**広告の並び替えはここが true になってから。**
   * 最初の描画で入れ替えると、サーバーが作ったHTMLと順番が食い違い、
   * Reactが画面を丸ごと作り直す（hydration mismatch）。
   */
  const [mounted, setMounted] = useState(false);
  const [gacha, setGacha] = useState<GachaView | null>(null);
  const [gachaSpinning, setGachaSpinning] = useState(false);
  /** バナー画像を出せるか。読めなければ色と文字だけの帯に落とす。 */
  const [gachaArtOk, setGachaArtOk] = useState(true);
  /** ガチャ本体の絵を出せるか。読めなければ絵文字の箱に落とす。 */
  const [gachaMachineOk, setGachaMachineOk] = useState(true);
  /** 回す動画を出せるか。読めなければ絵のまま揺らす。 */
  const [gachaVideoOk, setGachaVideoOk] = useState(true);
  const gachaVideo = useRef<HTMLVideoElement | null>(null);
  /** 流している演出を打ち切る手。押して飛ばすときに使う。 */
  const gachaSkip = useRef<(() => void) | null>(null);
  /**
   * ルーレット盤。**角度はDOMに直接あてる**（毎コマ setState すると、
   * 回っているあいだじゅう画面を作り直すことになる）。
   */
  const gachaWheel = useRef<HTMLDivElement | null>(null);
  /** いまの角度（度）。回している最中も、止まったあとも、ここが正。 */
  const gachaAngle = useRef(0);
  /** 動かしているコマ送りの番号。止めるときに使う。 */
  const gachaFrame = useRef(0);
  /** STOPが押されたら呼ぶ手。結果がまだ届いていないときは null のまま。 */
  const gachaStopAsk = useRef<(() => void) | null>(null);
  /** STOPが押されたか。**結果が届く前に押されることがある。** */
  const gachaStopped = useRef(false);
  /** STOPを出せる状態か（結果が届いたか）。ボタンの文字を変えるのに使う。 */
  const [gachaCanStop, setGachaCanStop] = useState(false);
  const [adPlacement, setAdPlacement] = useState<string>(DEFAULT_PLACEMENT);
  // 掲示板の上位に出すとき、どの大分類の一覧を狙うか。空なら全業種。
  const [adIndustry, setAdIndustry] = useState('');
  const [adStart, setAdStart] = useState('');
  const [adEnd, setAdEnd] = useState('');
  const [adDays, setAdDays] = useState(30);
  /** 無料券を使うか。既定は使う。取っておきたい人だけ外す。 */
  const [adUseGift, setAdUseGift] = useState(true);

  const [openStats, setOpenStats] = useState('');
  const [adStats, setAdStats] = useState<{ slot: AdSlot; days: AdDay[] } | null>(null);
  const [openPerk, setOpenPerk] = useState('');
  const perksFromProfile = useRef(false);
  // 比較用の選択だけを変え、会員自身のランクや利用権限には触れない。
  const [previewRankLevel, setPreviewRankLevel] = useState(initialStats.level);

  /**
   * ログアウト。**会員側にも入口が無かった。**
   * 外出先でスマホを見せる場面もあるので、自分で切れる口は要る。
   */
  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      await clearBrowserPush().catch(()=>undefined);
      await fetch('/api/auth/session', { method: 'DELETE' });
    } catch { /* 通信に失敗しても、開き直せば入り直しになる */ }
    window.location.assign('/');
  }

  function showToast(message: string) { setToast(message); window.setTimeout(() => setToast(''), 3800); }

  // 募集状況で先に切ってから、カテゴリの件数を数える。表示と件数がずれないようにする。
  const statusMatched = useMemo(() => requests.filter((item) => statusFilter === 'all' || (statusFilter === 'open') === isOpenRequest(item)), [requests, statusFilter]);
  const shown = useMemo(() => {
    const matched = statusMatched.filter((item) =>
      (filter === 'all' || workIntentFor(item.workIntent) === filter) &&
      (budgetFilter === 'all' || item.budgetBand === budgetFilter) &&
      // 希望エリアが入っていればそれで、無ければ投稿者の所在地で拾う。
      matchesArea(item, regionFilter) &&
      matchesIndustry(item.industryTags, industryFilter) &&
      matchesRequestKeyword(item, requestKeyword));
    // キーワードがあるときは、そのまま当たった投稿を先に出す。
    const ranked = requestKeyword.trim()
      ? [...matched].sort((a, b) => scoreRequestKeyword(b, requestKeyword) - scoreRequestKeyword(a, requestKeyword))
      : matched;
    // 業種別プロモーション。その業種で絞ったときだけ、出稿した人を先頭に出す。
    if (industryFilter === 'all') return ranked;
    const now = new Date().toISOString();
    const promoted = (item: BoardRequest) => item.promoUntil > now && matchesIndustry([item.promoIndustry], industryFilter);
    return [...ranked].sort((a, b) => Number(promoted(b)) - Number(promoted(a)));
  }, [budgetFilter, filter, industryFilter, regionFilter, requestKeyword, statusMatched]);
  // 通知はアプリを出してから。それまでは選んだ業種をホームのおすすめに使う。
  // 自分の投稿は外す。おすすめは「自分が紹介できる相手」を出す場所なので。
  // 判定は名前ではなくIDで行う。同姓同名の会員がいると、名前では他人の投稿まで消える。
  const { recommended, recommendedAll, ownMatching, recommendFallback } = useMemo(() => {
    const inGroup = (item: BoardRequest) => stats.notifyIndustries.some((industry) =>
      (getIndustryGroup(industry) && matchesIndustry(item.industryTags, getIndustryGroup(industry)!.name))
      || industryKeywordMatches([item.title, item.description, ...item.industryTags, ...(item.keywords ?? [])], industry));
    // オファーを出せる相手＝自分以外の、まだ募集中の投稿。
    const offerable = requests.filter((item) => !item.mine && isOpenRequest(item));
    const keywordMatches = new Set(offerable.filter((item) => !item.sample && matchingRecommendationKeyword(item, recommendationKeywords)).map((item) => item.id));
    const matched = [
      ...offerable.filter((item) => keywordMatches.has(item.id)),
      ...offerable.filter((item) => !keywordMatches.has(item.id) && inGroup(item)),
    ];
    return {
      // 業種が合う投稿がまだ無くても、棚は空にしない。
      // 掲示板に投稿があるのに棚だけ空だと「投稿されているのに出てこない」と見える。
      // その場合は募集中のものを並べ、理由を見出しの下に書く。
      recommended: (matched.length ? matched : offerable).slice(0, 12),
      // おすすめの画面は絞らずに全部並べる。棚（ホーム）は12件まで。
      recommendedAll: matched,
      recommendFallback: matched.length === 0 && offerable.length > 0,
      // 業種は合っているのに自分の投稿しか無い、という状態を見分けるため。
      // 「選んだのに何も出ない」と見えるのは、たいていこれ。
      ownMatching: requests.filter((item) => item.mine && isOpenRequest(item) && inGroup(item)).length,
    };
  }, [requests, stats.notifyIndustries, recommendationKeywords]);
  /**
   * 見ている人に**関係のある業種（大分類）**。広告を当てる相手はここで決める。
   *
   * 使うのは**登録してある業種**（自分の業種＋おすすめに出したい業種）で、
   * 画面でタップしている絞り込みではない。絞り込みはほとんどの人が触らないまま
   * 見ているので、そちらで当てると、業種を指定した広告がほぼ誰にも出なくなる。
   * メール通知はもともと登録業種で当てている。広告だけ揃っていなかった。
   */
  const myIndustryGroups = useMemo(() => {
    const names = new Set<string>();
    for (const value of [...stats.industries, ...stats.notifyIndustries]) {
      const group = getIndustryGroup(value)?.name;
      if (group) names.add(group);
    }
    return names;
  }, [stats.industries, stats.notifyIndustries]);

  /**
   * 届いたまま、まだ開いていないオファー。ホームのいちばん上に出す。
   *
   * **数えるのは「まだ開いていないもの」だけ。** 届いた総数で出すと、
   * 一度でも受け取った人の画面に、ずっと同じ知らせが出たままになる。
   * `offer.mine` が false のものが、自分あてに届いたオファー。
   * 未読はやり取りを開いた時点で消える（/api/messages が既読を書く）ので、
   * 見たあとは何もしなくても、この知らせは引っ込む。
   */
  const newOffers = useMemo(
    () => threads.filter((thread) => thread.kind !== 'dm' && !thread.offer.mine && thread.unread > 0),
    [threads]);

  const viewedRequests = useMemo(() => viewedHistory?.key === historyStorageKey
    ? viewedHistory.ids.map((id) => requests.find((item) => item.id === id && !item.sample)).filter((item): item is BoardRequest => Boolean(item))
    : [], [requests, viewedHistory, historyStorageKey]);
  const favoriteRequests = useMemo(() => favoriteIds.map((id) => requests.find((item) => item.id === id)).filter((item): item is BoardRequest => Boolean(item)), [favoriteIds, requests]);
  const canPostRequest = stats.requestLimit === UNLIMITED || stats.requestsThisMonth < stats.requestLimit;
  const count = (category: string) => {
    const pool = statusMatched.filter((item) => matchesRequestKeyword(item, requestKeyword));
    return category === 'all' ? pool.length : pool.filter((item) => workIntentFor(item.workIntent) === category).length;
  };
  const rankStart = rankThresholds[Math.max(0, stats.level - 1)] ?? 0;
  const rankProgress = stats.level >= rankThresholds.length ? 100 : Math.max(0, Math.min(100, ((stats.inviteCount - rankStart) / Math.max(1, stats.nextRankAt - rankStart)) * 100));
  /** 次のランクまで、あと何人を招待すればよいか。 */
  const invitesToNextRank = Math.max(0, stats.nextRankAt - stats.inviteCount);
  // 初回ロードのTOPだけで案内する。画面内の移動や戻る操作では繰り返さない。
  // 登録後の案内を優先し、使い方ガイドとは重ねない（ガイドはマイページから開ける）。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const page = window as Window & { tasukiEntryPromptHandled?: boolean };
      if (page.tasukiEntryPromptHandled) return;
      page.tasukiEntryPromptHandled = true;
      const kind = entryPrompt(window.location.href, document.referrer, entry?.type ?? 'navigate', entry?.name ?? window.location.href);
      const url = new URL(window.location.href);
      const freshSignupMarker = takeSignupHomeInstallMarker(initialStats.memberId);
      const offerInstall = freshSignupMarker && kind === 'registered'
        && url.searchParams.get('welcome') === 'registered'
        && (entry?.type ?? 'navigate') === 'navigate' && canOfferHomeScreenGuide();
      if (kind) {
        // 入口の重複フォームをなくしたぶん、初回の会社情報はここで一度だけ入力する。
        if (kind === 'registered' && !initialStats.company.trim()) {
          setRegistrationProfilePending(true);
          setActiveTab('profile');
          if (offerInstall) setHomeScreenGuide('profile');
          return; // 再読み込みでも入力画面に戻れるよう、完了するまで welcome を残す。
        }
        if (offerInstall) setHomeScreenGuide('welcome');
        else setModal(current => current ?? (kind === 'registered' ? 'welcomePost' : 'welcomeConsult'));
        url.searchParams.delete('welcome');
        if (['invited', 'early'].includes(url.searchParams.get('login') ?? '')) url.searchParams.delete('login');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialStats.company, initialStats.memberId]);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('billing');
    if (!result) return;
    window.history.replaceState(null, '', window.location.pathname);
    const timer = window.setTimeout(() => showToast(result === 'done'
      ? 'お手続きありがとうございます。プランの反映まで少しお待ちください。'
      : 'お手続きを中断しました。プランは変わっていません。'), 60);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => () => {
    if (photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);
  useEffect(() => () => {
    if (cropSource.startsWith('blob:')) URL.revokeObjectURL(cropSource);
  }, [cropSource]);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const savedFavorites = window.localStorage.getItem(favoriteStorageKey);
        const parsedFavorites = savedFavorites ? JSON.parse(savedFavorites) : [];
        setFavoriteIds(Array.isArray(parsedFavorites) ? parsedFavorites : []);
      } catch {
        setFavoriteIds([]);
      } finally {
        setLocalListsReady(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [initialRequests]);
  useEffect(() => {
    // Account-bound: never render or copy the old shared/seeded v1 history.
    const frame = window.requestAnimationFrame(() => {
      try {
        setViewedHistory({ key: historyStorageKey, ids: readViewedRequestIds(window.localStorage.getItem(historyStorageKey)) });
      } catch { setViewedHistory({ key: historyStorageKey, ids: [] }); }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [historyStorageKey]);
  useEffect(() => {
    if (viewedHistory?.key !== historyStorageKey) return;
    try { window.localStorage.setItem(historyStorageKey, JSON.stringify(viewedHistory.ids)); }
    catch { /* Browsing history remains available within this page. */ }
  }, [historyStorageKey, viewedHistory]);
  useEffect(() => {
    if (!localListsReady) return;
    window.localStorage.setItem(favoriteStorageKey, JSON.stringify(favoriteIds));
  }, [favoriteIds, localListsReady]);
  // 自分の投稿は、マイページを開いたときに読む。掲示板の一覧には
  // 期限切れや募集終了のものが出ないので、別に引く必要がある。
  const loadMyRequests = useCallback(async () => {
    const response = await fetch('/api/my-requests');
    if (!response.ok) return;
    const data = await response.json() as { requests: MyRequest[] };
    setMyRequests(data.requests ?? []);
  }, []);
  useEffect(() => {
    if (activeTab !== 'mypage' && activeTab !== 'posts') return;
    let alive = true;
    fetch('/api/my-requests').then((response) => response.ok ? response.json() : null)
      .then((data) => { if (alive && data) setMyRequests((data as { requests: MyRequest[] }).requests ?? []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeTab]);

  // 個別メッセージ。**下のメニューの数字に使うので、最初に一度は必ず読む。**
  // どの画面にいても未読が分かるようにしておかないと、「メッセージ」を押す
  // 理由が生まれない。開いたときには読み直して、送った直後の分も出す。
  useEffect(() => {
    let alive = true;
    fetch('/api/messages').then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!alive || !data) return;
        const payload = data as { threads: MessageThread[]; unread: number };
        setThreads(payload.threads ?? []);
        setUnreadMessages(payload.unread ?? 0);
      })
      .catch(() => { /* 読めなくても画面は動かす。数字が出ないだけ。 */ })
      .finally(() => { if (alive) setThreadsLoading(false); });
    return () => { alive = false; };
  }, [activeTab]);

  // 目当ての欄まで送る。**描き終わってから測る。** 切り替えた直後はまだ
  // その欄が画面に無いので、位置を測っても意味がない。
  useEffect(() => {
    if (activeTab !== 'profile' || !profileFocus) return;
    // 1拍おいてから測る。切り替えた直後は、まだ位置が決まりきっていない。
    const timer = window.setTimeout(() => {
      document.getElementById(profileFocus)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setProfileFocus('');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, profileFocus]);

  /** ここまで読んだ、と記録して数字を減らす。開いたときに呼ぶ。 */
  const markRead = useCallback(async (key: string) => {
    // 押した瞬間に数字を減らす。通信の往復を待たせない。
    setThreads((current) => current.map((item) => item.key === key ? { ...item, unread: 0 } : item));
    setUnreadMessages((current) => Math.max(0, current - (threads.find((item) => item.key === key)?.unread ?? 0)));
    try {
      const response = await fetch('/api/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
      if (!response.ok) return;
      const data = await response.json() as { threads: MessageThread[]; unread: number };
      setThreads(data.threads ?? []); setUnreadMessages(data.unread ?? 0);
    } catch { /* 記録できなくても、開くこと自体は止めない。 */ }
  }, [threads]);

  useEffect(() => {
    if (activeTab !== 'recommend-members') return;
    // The render ignores stale results by memberRecommendationKey; goTab clears on entry.
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/members/recommendations', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('member recommendations unavailable');
        const data = await response.json() as { configured: boolean; members: RecommendedMember[] };
        if (typeof data.configured !== 'boolean' || !Array.isArray(data.members)) throw new Error('invalid recommendations');
        if (!controller.signal.aborted) setMemberRecommendations({ ...data, key: memberRecommendationKey, status: 'ready' });
      } catch {
        if (!controller.signal.aborted) setMemberRecommendations({ key: memberRecommendationKey, status: 'error' });
      }
    })();
    return () => controller.abort();
  }, [activeTab, memberRecommendationKey]);

  // A new matching request appears while Recommendations is open, without sending notifications.
  useEffect(() => {
    if (activeTab !== 'recommend' || !hasRecommendationKeywords) return;
    let current: AbortController | null = null;
    const viewerId = stats.memberId;
    const load = () => {
      if (document.visibilityState !== 'visible' || current) return;
      const controller = new AbortController();
      current = controller;
      fetch('/api/board', { signal: controller.signal, cache: 'no-store' })
        .then(async (response) => {
          if (!response.ok) return;
          const data = await response.json() as { requests?: BoardRequest[]; stats?: MemberStats };
          if (!controller.signal.aborted && data.stats?.memberId === viewerId && Array.isArray(data.requests)) setRequests(data.requests);
        }).catch(() => {}).finally(() => { if (current === controller) current = null; });
    };
    load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener('focus', load);
    return () => { current?.abort(); window.clearInterval(timer); window.removeEventListener('focus', load); };
  }, [activeTab, hasRecommendationKeywords, stats.memberId]);

  // 会員を探す。**開いているときだけ引く。** 条件が変わるたびに引き直すが、
  // 打っている途中で毎文字たたかないよう、少し待ってからにする。
  useEffect(() => {
    if (activeTab !== 'search' || searchMode !== 'members') return;
    let alive = true;
    const params = new URLSearchParams();
    if (memberKeyword.trim()) params.set('q', memberKeyword.trim());
    if (memberIndustry !== 'all') params.set('industry', memberIndustry);
    if (memberPrefecture !== 'all') params.set('prefecture', memberPrefecture);
    const timer = window.setTimeout(() => {
      fetch(`/api/members?${params}`).then((response) => response.ok ? response.json() : null)
        .then((data) => { if (alive && data) setMembers((data as { members: MemberCard[] }).members ?? []); })
        .catch(() => { if (alive) setMembers([]); });
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [activeTab, searchMode, memberKeyword, memberIndustry, memberPrefecture]);

  // 紹介の受け箱の件数。中身はモーダルを開いたときに読むので、ここは数だけ。
  //
  // ホームでも読むのは、**届いたオファーがあることを気づかせるため**。
  // マイページを開いた人にしか知らせないと、いちばん肝心な「あなたに届いて
  // います」が届かないまま終わってしまう。
  useEffect(() => {
    if (activeTab !== 'mypage' && activeTab !== 'home') return;
    let alive = true;
    fetch('/api/introductions').then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!alive || !data) return;
        const payload = data as { introductions: { locked?: boolean }[]; sent: unknown[] };
        setIntroCounts({ received: payload.introductions?.length ?? 0, sent: payload.sent?.length ?? 0 });
        const locked = payload.introductions?.filter((item) => item.locked).length ?? 0;
        setLockedIntros(locked);
        if (locked && !upgradeShown.current) {
          upgradeShown.current = true;
          setUpgradeNote('');
          setModal('upgrade');
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeTab]);

  // 支払い履歴と領収書。Stripeに問い合わせるので、マイページを開いたときに1回だけ。
  useEffect(() => {
    if (activeTab !== 'mypage' || receipts) return;
    let alive = true;
    fetch('/api/billing/receipts').then((response) => response.ok ? response.json() : null)
      .then((data) => { if (alive && data) setReceipts((data as { records: BillingRecord[] }).records ?? []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeTab, receipts]);

  // 招待とお支払いの状態。**タブに関係なく、1回だけ読む。**
  //
  // 以前はマイページを開いている間だけ読んでいた。だが招待の数字は招待ページ、
  // 申し込みボタンはプランページで要る。しかもタブを移ると、飛んでいる途中の
  // 応答を捨てたうえで読み直しもしなかったので、**マイページを開いてすぐ
  // プランを押すと、読み込みが終わる前にタブが変わって referral が永久に
  // 空のまま**になっていた。そうなるとStripeが正しく設定されていても
  // 「準備中です」と出て、申し込みボタンが消える。
  //
  // この応答は資格の判定（DBの書き込み）とStripeへの問い合わせを含むので
  // 遅い。だから ref で押さえて、1回だけにしている。
  const referralLoading = useRef(false);
  useEffect(() => {
    if (referralLoading.current) return;
    referralLoading.current = true;
    fetch('/api/referral').then((response) => response.ok ? response.json() : null)
      .then((data) => {
        // 「まだ読んでいない」と「読めなかった」を区別する。どちらも referral が
        // 空なので、区別しないと申し込みボタンが消えた理由が誰にも分からない。
        if (data) setReferral(data as ReferralSummary & { url: string });
        else setReferralFailed(true);
      })
      .catch(() => setReferralFailed(true));
  }, []);

  // 出稿枠はWebだけの機能。下のメニューからいつでも開けるので、タブに関係なく読む。
  // ガチャは開いた時点で一度だけ読む。期間外なら open:false が返るだけで、
  // 画面には何も出ない。
  useEffect(() => { if (SHOW_MEMBER_GACHA) loadGacha(); }, []);

  /**
   * **その日はじめてホームを開いたときだけ、ガチャを自動で開く。**
   *
   * 「今日」はサーバーが返した日本時間の日付を使う（端末の時計や時間帯が
   * ずれていると、1日に何度も開いたり、まる1日開かなかったりする）。
   * 開いたことは端末に覚えさせる。引かずに閉じた人に、同じ日に何度も
   * かぶせない。使い方の案内（チュートリアル）が出ているあいだは待つ。
   */
  useEffect(() => {
    if (!SHOW_MEMBER_GACHA || !gacha?.season || gacha.drawnToday || tutorial || homeScreenGuide || modal || activeTab !== 'home') return;
    let seen = '';
    try { seen = localStorage.getItem(GACHA_SEEN_KEY) ?? ''; } catch { return; }
    if (seen === gacha.today) return;
    try { localStorage.setItem(GACHA_SEEN_KEY, gacha.today); } catch { /* 保存できなくても開く */ }
    const timer = setTimeout(() => setModal('gacha'), 600);
    return () => clearTimeout(timer);
  }, [gacha, tutorial, homeScreenGuide, modal, activeTab]);


  /**
   * 引き終わったあとに開き直したときの、盤の止め位置。**結果と合わせる。**
   * 上を向いているコマと、下に出ている結果が食い違うと、どちらが本当なのか
   * 分からなくなる。ここは動かさず、いきなりその向きにする。
   */
  useEffect(()=>watchBoardViewport(),[]);
  useEffect(() => {
    if (activeTab !== 'home') return;
    const shell=document.querySelector<HTMLElement>('.app-shell');
    if(!shell)return;
    function onScroll() {
      if (!shell || shell.clientHeight + shell.scrollTop < shell.scrollHeight - 280) return;
      setHomeVisibleCount((current) => Math.min(requests.length, current + 8));
    }
    shell.addEventListener('scroll', onScroll, { passive: true });
    return () => shell.removeEventListener('scroll', onScroll);
  }, [activeTab, requests.length]);

  useEffect(() => {
    if (modal !== 'gacha' || gachaSpinning) return;
    const season = gacha?.season;
    if (!season || season.motion !== 'wheel' || !gacha?.drawnToday || !gacha.prize) return;
    const node = gachaWheel.current;
    const segments = season.segments;
    if (!node || !segments.length) return;
    // **もう向きが決まっているなら動かさない。** 回して止めた直後もここへ
    // 戻ってくるので、置き直すと、止まったばかりの盤がカクッと跳ぶ。
    // 開き直したときは盤ごと作り直されていて、向きは空になっている。
    if (node.style.transform) return;
    const span = 360 / segments.length;
    // 開き直すたびに向きが変わらないよう、**いちばん手前のコマ**に決め打ちする。
    const spot = Math.max(0, segments.indexOf(gacha.prize.key));
    gachaAngle.current = ((360 - (spot + 0.5) * span) % 360 + 360) % 360;
    node.style.transform = `rotate(${gachaAngle.current}deg)`;
  }, [modal, gachaSpinning, gacha]);

  /** 画面を離れるときは、回しているコマ送りを止める。 */
  useEffect(() => () => cancelAnimationFrame(gachaFrame.current), []);

  // 画面が立ち上がったことを1回だけ記録する。広告の並び替えはこれを待つ。
  useEffect(() => {
    const id = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(id);
  }, []);

  // 設定を開いた時点でも読み直して、他の人に取られた枠が残って見えないようにする。
  useEffect(() => {
    if (activeTab === 'search' && modal !== 'ads') return;
    let alive = true;
    fetch('/api/ads').then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!alive || !data) return;
        const offer = data as AdOffer;
        setAdInfo(offer);
        // まだ1枠も持っていない人は、そのまま出す流れから始める。
        if (offer.eligible && offer.ready && !offer.slots.length) setAdFlow(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeTab, modal]);

  // 決済から戻ったときの案内。買った直後の人には、出稿の設定をそのまま開く。
  // URLに残った印はすぐ消す（再読込で二度出さないため）。
  useEffect(() => {
    if (!adReturn) return;
    window.history.replaceState(null, '', window.location.pathname);
    const timer = window.setTimeout(() => {
      if (adReturn === 'cancel') return showToast('お申し込みを取りやめました。枠は解放されます。');
      if (adReturn === 'extend-cancel') {
        if (adReturnId) void fetch(`/api/ads/${encodeURIComponent(adReturnId)}/extend`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cancel: true }) }).catch(() => undefined);
        setModal('ads');
        return showToast('掲載期間の延長を取りやめました。');
      }
      setModal('ads');
      showToast(adReturn === 'extend-done' ? '掲載期間の延長を受け付けました。反映まで少しお待ちください。' : '枠を確保しました。掲載する内容を入れてください。');
    }, 60);
    return () => window.clearTimeout(timer);
  }, [adReturn, adReturnId]);

  // --- ランクの特典を使うところ -------------------------------------------
  // 押せるかどうかの判断はここに集める。実際に止めるのは必ずAPI側（db/data.ts）。
  const isPinned = (need: BoardRequest) => need.pinnedUntil > new Date().toISOString();
  const canExtend = (need: BoardRequest) => canExtendRequest(stats.level) && !need.extendedAt && !isUnlimitedListingDeadline(need.deadline);

  function ownerToolsNote(need: BoardRequest) {
    if (!canExtendRequest(stats.level)) return `募集の延長は GOLD から使えます。あと${Math.max(0, rankThresholds[1] - stats.inviteCount)}人の仲間をご招待いただくと GOLD です。`;
    if (isPinned(need)) return 'いま一覧のいちばん上に出ています。';
    return '延長は1件につき1回までです。一覧の上位に出すのは、広告メニューからお申し込みいただけます。';
  }


  async function extendOwnRequest(need: BoardRequest) {
    if (busy) return;
    setBusy(true);
    const response = await fetch(`/api/requests/${encodeURIComponent(need.id)}/extend`, { method: 'POST' });
    const result = await response.json() as { deadline?: string; error?: string };
    setBusy(false);
    if (!response.ok) return showToast(result.error ?? '延長できませんでした。');
    showToast(`募集期限を ${result.deadline} まで延ばしました。`);
    await refreshBoard();
    setSelected((current) => current && current.id === need.id ? { ...current, deadline: result.deadline ?? current.deadline, extendedAt: new Date().toISOString(), status: 'open' } : current);
  }

  async function refreshBoard() {
    const response = await fetch('/api/board');
    if (!response.ok) return;
    const data = await response.json() as { requests: BoardRequest[]; stats: MemberStats; ads: AdSlot[] };
    setRequests(data.requests); setStats(data.stats); setAds(data.ads ?? []);
  }

  async function chooseRequestVideo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setVideoProgress(0);
    // 実時間かかるので、進み具合を出しながら待たせる。
    const result = await compressVideo(file, setVideoProgress);
    setVideoProgress(-1);
    if (!result.ok) return showToast(result.error);
    setRequestVideo(result.file);
    setRequestVideoPreview((current) => { if (current) URL.revokeObjectURL(current); return URL.createObjectURL(result.file); });
  }

  function removeRequestVideo() {
    setRequestVideoPreview((current) => { if (current) URL.revokeObjectURL(current); return ''; });
    setRequestVideo(null);
  }

  function chooseRequestPhoto(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!picked.length) return;
    // 送る前に端末で小さいJPEGへ焼き直すので、元の大きさは細かく見ない
    // （顔写真と同じ扱い。いまのスマホの写真は10MBを超えることがある）。
    if (picked.some((file) => file.size > 60 * 1024 * 1024)) return showToast('写真が大きすぎます。別の写真をお試しください。');
    const room = photoLimit(stats.level) - requestPhotos.length;
    if (room <= 0) return showToast(`写真は${photoLimit(stats.level)}枚までです。`);
    const added = picked.slice(0, room);
    if (added.length < picked.length) showToast(`写真は${photoLimit(stats.level)}枚までなので、${added.length}枚だけ追加しました。`);
    setRequestPhotos((current) => [...current, ...added]);
    setRequestPhotoPreviews((current) => [...current, ...added.map((file) => URL.createObjectURL(file))]);
  }

  function removeRequestPhoto(index: number) {
    setRequestPhotos((current) => current.filter((_, at) => at !== index));
    setRequestPhotoPreviews((current) => {
      const target = current[index];
      if (target?.startsWith('blob:')) URL.revokeObjectURL(target);
      return current.filter((_, at) => at !== index);
    });
  }

  function clearRequestPhoto() {
    setRequestPhotos([]);
    setRequestPhotoPreviews((previous) => { previous.forEach((url) => { if (url.startsWith('blob:')) URL.revokeObjectURL(url); }); return []; });
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    const form = event.currentTarget;
    const body = new FormData(form);
    body.delete('photo');
    body.set('industryTags', JSON.stringify(requestIndustries));
    const keywordsForSave = requestKeywordDraft.trim()
      ? addRequestKeywords(requestKeywords, requestKeywordDraft).next
      : requestKeywords;
    body.set('keywords', JSON.stringify(keywordsForSave));
    // 一覧用と詳細用を端末で作ってから送る。サーバーは変換しない。
    for (const photo of requestPhotos) {
      const [thumb, full] = await Promise.all([listThumbnail(photo), detailImage(photo)]);
      body.append('imageThumb', thumb);
      body.append('imageFull', full);
    }
    body.delete('videoPick');
    if (requestVideo) body.set('video', requestVideo);

    // 編集は PATCH。通知は出さない（同じ投稿で何度も知らせない）。
    const editing = editingRequest;
    const response = editing
      ? await fetch(`/api/requests/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body })
      : await fetch('/api/board', { method: 'POST', body });
    const result = await response.json() as { error?: string; reached?: number }; setBusy(false);
    if (!response.ok) return showToast(result.error ?? (editing ? '保存できませんでした。' : '投稿できませんでした。'));
    removeRequestVideo();
    // 広告にする、を選んでいたら、投稿の見出しと本文を持って申し込みへ進む。
    const toAd = !editing && postAsAd;
    const adSeed = { title: String(body.get('title') ?? ''), description: String(body.get('description') ?? '') };
    if (requestDraftId) void fetch(`/api/drafts/${encodeURIComponent(requestDraftId)}`, { method: 'DELETE' }).catch(() => undefined);
    setRequestDraftId(''); setRequestDraftPayload(null);
    setModal(null); setEditingRequest(null); form.reset(); setRequestIndustries([]); setRequestKeywords([]); setRequestKeywordDraft(''); setRequestKeywordError(''); clearRequestPhoto();
    setPostAsAd(false);
    await refreshBoard();
    await loadMyRequests().catch(() => {});
    if (toAd) {
      openAdSettings();
      startAdFlow(adSeed);
      return showToast('投稿しました。続けて広告のお申し込みへ進みます。');
    }
    // **届いた人数をその場で返す。** 出した人にいちばん効くのは「届いている」
    // 実感で、それが返らないと2件目が出ない。0人のときは数を出さず、
    // 業種を選べば届くことだけを伝える（0という数字は落胆にしかならない）。
    showToast(editing ? '案件を保存しました。'
      : result.reached
        ? `案件を投稿しました。この業種を待っている会員 ${result.reached}人にお知らせしました。`
        : '案件を投稿しました。「詳しく書く」から業種を選ぶと、その業種の会員にお知らせが届きます。');
  }

  async function submitIntroduction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // 宛先は案件か広告のどちらか。どちらも無ければ送らない。
    if (!selected && !offerAd) return;
    setBusy(true);
    const form = event.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    const target = offerAd ? { adId: offerAd.id } : { requestId: selected?.id };
    const response = await fetch('/api/introductions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...raw, ...target, kind: offerKind, consentConfirmed: raw.consentConfirmed === 'on' }) });
    const result = await response.json() as { error?: string; paywall?: boolean }; setBusy(false);
    if (!response.ok) {
      // プランが足りないときは、赤い一言で終わらせずに案内まで出す。
      if (result.paywall) { setUpgradeNote(result.error ?? ''); setModal('upgrade'); return; }
      return showToast(result.error ?? 'オファーを送れませんでした。');
    }
    setModal(null); setOfferAd(null); form.reset(); await refreshBoard(); showToast('オファーを送りました。');
  }

  function addProfileIndustry(key: 'industries' | 'notifyIndustries', max: number, raw = industryDraft[key]) {
    const name = raw.trim();
    const selected = key === 'industries' ? profileIndustries : profileNotifyIndustries;
    const error = !normalizeIndustryKeyword(name) ? '業種名を入力してください。'
      : raw.length > 40 || hasIndustryControlCharacter(raw) ? '業種名は改行せず40文字以内で入力してください。'
      : selected.some((value) => normalizeIndustryKeyword(value) === normalizeIndustryKeyword(name)) ? 'その業種は追加済みです。'
      : selected.length >= max ? `業種は${max}個までです。登録済みの業種を削除してから追加してください。`
      : '';
    if (error) return setIndustryDraftError((current) => ({ ...current, [key]: error }));
    if (key === 'industries') setProfileIndustries((current) => [...current, name]);
    else setProfileNotifyIndustries((current) => [...current, name]);
    setIndustryDraft((current) => ({ ...current, [key]: '' }));
    setIndustryDraftError((current) => ({ ...current, [key]: '' }));
  }

  async function saveProfile() {
    if (industryDraft.industries.trim() || industryDraft.notifyIndustries.trim()) {
      showToast('入力した業種がまだ追加されていません。「追加する」を押してから保存してください。');
      return;
    }
    setBusy(true);
    const body = new FormData();
    // 会場は画面から外してある。送らないことで、保存済みの値を空で上書きしない。
    body.set('company', profileCompany); body.set('positionTitle', profilePosition);
    body.set('displayName', profileName.trim()); body.set('nameKana', profileNameKana.trim());
    body.set('companyKana', profileCompanyKana.trim());
    body.set('businessArea', profileArea); body.set('industries', JSON.stringify(profileIndustries));
    body.set('notifyIndustries', JSON.stringify(profileNotifyIndustries)); body.set('annualRevenueBand', profileRevenue); body.set('facebookUrl', profileFacebook);
    body.set('companyPr', profileCompanyPr.trim());
    if (profilePhoto) body.set('avatar', profilePhoto);
    const response = await fetch('/api/profile', { method: 'PATCH', body });
    const result = await response.json() as { error?: string; avatarUrl?: string }; setBusy(false);
    if (!response.ok) return showToast(result.error ?? 'プロフィールを保存できませんでした。');
    const avatarUrl = result.avatarUrl ?? stats.avatarUrl;
    setStats((current) => ({ ...current, displayName: profileName.trim(), nameKana: profileNameKana.trim(), company: profileCompany, companyKana: profileCompanyKana.trim(), venue: stats.venue, positionTitle: profilePosition, businessArea: profileArea, primaryIndustry: profileIndustries[0] ?? '', industries: profileIndustries, notifyIndustries: profileNotifyIndustries, annualRevenueBand: profileRevenue, facebookUrl: profileFacebook, companyPr: profileCompanyPr.trim(), avatarUrl }));
    setProfilePhoto(null); setPhotoPreview(avatarUrl);
    await refreshBoard(); showToast('プロフィールを保存しました。');
    if (registrationProfilePending) {
      setRegistrationProfilePending(false);
      const url = new URL(window.location.href);
      url.searchParams.delete('welcome');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      setActiveTab('home');
      setModal('welcomePost');
    }

  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // **種類と大きさで弾かない。** 切り抜きのときに800pxのJPEGへ焼き直すので、
    // 送るのは何を選んでも必ず200KBほどのJPEGになる。ここで元の写真を
    // 5MBで切っていたせいで、いまのiPhoneで撮った写真が登録できなかった。
    // HEICも同じ。種類の名前ではなく、**端末で読めるかどうか**だけを見る。
    if (file.size > 60 * 1024 * 1024) return showToast('写真が大きすぎます。別の写真をお試しください。');
    setPhotoChecking(true);
    const source = URL.createObjectURL(file);
    try {
      await loadPhoto(source);
    } catch {
      URL.revokeObjectURL(source);
      setPhotoChecking(false);
      // 読めないまま切り抜き画面を開くと、真っ白なまま「決定」も押せない
      // 行き止まりになる。開く前に止めて、次にどうすればよいかまで出す。
      return showToast('この写真は読み込めませんでした。カメラロールから選び直すか、別の写真をお試しください。');
    }
    setPhotoChecking(false);
    if (cropSource.startsWith('blob:')) URL.revokeObjectURL(cropSource);
    setCropSource(source); setCropFileName(file.name); setCrop({ x: 0, y: 0 }); setZoom(1); setCroppedArea(null);
  }

  async function confirmCrop() {
    if (!cropSource || !croppedArea) return;
    setCropping(true);
    try {
      const croppedFile = await makeCroppedPhoto(cropSource, croppedArea, cropFileName);
      setProfilePhoto(croppedFile); setPhotoPreview(URL.createObjectURL(croppedFile));
      URL.revokeObjectURL(cropSource); setCropSource('');
      showToast('トリミングしました。プロフィールを保存してください。');
    } catch {
      showToast('写真をトリミングできませんでした。別の写真をお試しください。');
    } finally {
      setCropping(false);
    }
  }

  function openRequest() {
    beginRequest();
  }

  function beginRequest() {
    setEditingRequest(null); setRequestIndustries([]); setRequestIndustryGroup('IT・システム'); setRequestKeywords([]); setRequestKeywordDraft(''); setRequestKeywordError(''); clearRequestPhoto(); removeRequestVideo();
    setRequestDraftId(''); setRequestDraftPayload(null);
    setRequestDetail(false);
    setModal('request');
  }

  /** 自分の投稿を直す。同じモーダルを、中身を入れて開く。 */
  function openEditRequest(item: MyRequest) {
    // 直すときは開いて出す。閉じていると、書いてあるものが消えたように見える。
    setRequestDetail(true);
    setEditingRequest(item);
    setRequestIndustries(item.industryTags);
    setRequestKeywords(item.keywords ?? []);
    setRequestKeywordDraft('');
    setRequestKeywordError('');
    setRequestIndustryGroup(getIndustryGroup(item.industryTags[0] ?? '')?.name ?? 'IT・システム');
    clearRequestPhoto(); removeRequestVideo();
    setModal('request');
  }

  function closeRequestModal() {
    setModal(null); setEditingRequest(null); setRequestDraftPayload(null);
  }

  /** 自分の投稿を消す。取り消せないので、確かめてから呼ぶ。 */
  async function confirmDeleteRequest() {
    const target = deletingRequest;
    if (!target) return;
    setBusy(true);
    const response = await fetch(`/api/requests/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
    const result = await response.json() as { error?: string }; setBusy(false);
    setDeletingRequest(null);
    if (!response.ok) return showToast(result.error ?? '削除できませんでした。');
    await refreshBoard();
    await loadMyRequests().catch(() => {});
    showToast('案件を削除しました。');
  }

  // これまでに出した広告。自分の投稿で広告を開いたときに、一度だけ読む。
  // 買う画面（/api/ads）とは別の道なので、広告タブを見ていなくてもここで完結する。
  useEffect(() => {
    if (activeTab !== 'posts' || postKind !== 'ad' || adHistory !== null) return;
    let alive = true;
    fetch('/api/ads/history')
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (alive) setAdHistory(data ? (data as { ads: AdSlot[] }).ads : []); })
      .catch(() => { if (alive) setAdHistory([]); });
    return () => { alive = false; };
  }, [activeTab, postKind, adHistory]);

  useEffect(() => {
    if (activeTab !== 'posts' && modal !== 'request' && modal !== 'ads') return;
    let alive = true;
    fetch('/api/drafts').then((response) => response.ok ? response.json() : null)
      .then((data) => { if (alive && data) setDrafts((data as { drafts: typeof drafts }).drafts ?? []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeTab, modal]);

  async function saveRequestDraft(form: HTMLFormElement) {
    const body = new FormData(form);
    const payload = {
      intent: String(body.get('intent') ?? ''),
      title: String(body.get('title') ?? ''),
      description: String(body.get('description') ?? ''),
      budgetBand: String(body.get('budgetBand') ?? ''),
      budgetLabel: String(body.get('budgetLabel') ?? ''),
      area: String(body.get('area') ?? ''),
      deadline: String(body.get('deadline') ?? ''),
      industryTags: requestIndustries,
      keywords: requestKeywordDraft.trim() ? addRequestKeywords(requestKeywords, requestKeywordDraft).next : requestKeywords,
    };
    const response = await fetch('/api/drafts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: requestDraftId || undefined, kind: 'request', payload }) });
    const result = await response.json() as { draft?: { id: string }; error?: string };
    if (!response.ok) return showToast(result.error ?? '下書きを保存できませんでした。');
    setRequestDraftId(result.draft?.id ?? '');
    showToast('下書きを保存しました。自分の投稿から続きを書けます。');
  }

  async function saveAdDraft() {
    const response = await fetch('/api/drafts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: adDraftId || undefined, kind: 'ad', payload: { placement: adPlacement, title: adDraft.title, description: adDraft.description, linkUrl: adDraft.linkUrl, industry: adIndustry, startDate: adStart, endDate: adEnd, days: adDays } }) });
    const result = await response.json() as { draft?: { id: string }; error?: string };
    if (!response.ok) return showToast(result.error ?? '下書きを保存できませんでした。');
    setAdDraftId(result.draft?.id ?? adDraftId);
    showToast('下書きを保存しました。自分の投稿から続きを書けます。');
  }

  async function confirmDeleteAd() {
    const target = deletingAd;
    if (!target || busy) return;
    setBusy(true);
    const response = await fetch(`/api/ads/${encodeURIComponent(target.id)}?remove=1`, { method: 'DELETE' });
    setBusy(false); setDeletingAd(null);
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      return showToast(result?.error ?? '削除できませんでした。');
    }
    setAdHistory((current) => (current ?? []).filter((ad) => ad.id !== target.id));
    setAdInfo((current) => current ? { ...current, slots: current.slots.filter((ad) => ad.id !== target.id) } : current);
    showToast('広告を削除しました。');
  }

  /**
   * 掲載を途中で取り下げる。**戻せない。**
   * 空いた枠はすぐ次の人が押さえられるので、戻す道は用意していない。
   */
  async function confirmWithdrawAd() {
    const target = withdrawingAd;
    if (!target || busy) return;
    setBusy(true);
    const response = await fetch(`/api/ads/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
    setBusy(false); setWithdrawingAd(null);
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      return showToast(result?.error ?? '取り下げられませんでした。');
    }
    // 買う画面と自分の投稿の両方に同じ枠が出る。**両方その場で直す。**
    // 片方だけだと、行き来したときに掲載中と停止中が食い違って見える。
    setAdInfo((current) => (current
      ? { ...current, slots: current.slots.map((ad) => ad.id === target.id ? { ...ad, status: 'stopped' } : ad) }
      : current));
    setAdHistory((current) => (current ?? []).map((ad) => ad.id === target.id ? { ...ad, status: 'stopped' } : ad));
    showToast('掲載を取り下げました。');
  }

  /** 広告あてにオファーする。入力も線引きも案件と同じで、宛先が違うだけ。 */
  /** ほかの会員のプロフィールを開く。掲示板の外へは出さない。 */
  async function openMember(memberId: string) {
    setMemberProfileTab('blog'); setMemberProfile(null); setMemberLoading(true); setModal('member');
    try {
      const response = await fetch(`/api/members/${encodeURIComponent(memberId)}`);
      if (!response.ok) { closeOverlay(); return showToast('この会員のプロフィールを開けませんでした。'); }
      setMemberProfile(await response.json() as MemberProfile);
    } catch {
      closeOverlay(); showToast('通信に失敗しました。時間をおいてお試しください。');
    } finally {
      setMemberLoading(false);
    }
  }

  function openAdIntroduction(ad: AdSlot) {
    // 自分の広告に自分でオファーはできない。送ってから断られるより、
    // 押した時点で「どこで見られるか」まで伝えるほうが早い。
    if (ad.mine) return showToast('ご自身の広告です。届いたオファーは「広告」タブから見られます。');
    setOfferAd(ad); setSelected(null); setOfferKind('referral'); setModal('intro');
  }

  function openIntroduction(need: BoardRequest) {
    // 見本の投稿には送れない。**送ってから断るのは失礼にあたる。**
    if (need.sample) return showToast('これは掲示板の見本です。実在の会員の投稿ではありません。');
    setOfferAd(null); setOfferKind('referral');
    setSelected(need); setModal('intro');
  }


  // いちばん近い空いている日。カレンダーの初期値に使う。
  // 空きは場所ごとに違う。いま選んでいる場所のぶんだけ見る。
  const adCalendarDays = adInfo?.calendars[adPlacement] ?? [];
  const currentPlacement = adInfo?.placements.find((item) => item.key === adPlacement) ?? adPlacements[0];
  const nextOpenDay = adCalendarDays.find((day) => day.remaining > 0);
  // 選んだ期間に満枠の日が1日でもあれば申し込めない。
  const periodOpen = useMemo(() => {
    if (!adInfo || !adStart || !adEnd) return false;
    const last = adEnd;
    const span = inclusiveDays(adStart, last);
    const inRange = adCalendarDays.filter((day) => day.date >= adStart && day.date <= last);
    return span >= AD_MIN_DAYS && inRange.length === span && inRange.every((day) => day.remaining > 0);
  }, [adInfo, adCalendarDays, adStart, adEnd, adDays]);
  /**
   * ガチャの無料券で、いま選んでいる日数を全部まかなえるか。
   * **まかなえるときだけ無料になる。** 足りないぶんを値引きにすると、
   * 支払いが途中で止まったときに券だけ消える（サーバー側も同じ線引き）。
   */
  /**
   * ガチャの入口に出す、日ごとに変わるひとこと。**1か所で作る。**
   * バナーの上と下で別々に書くと、片方だけ直し忘れる。
   */
  const gachaStatusLine = !gacha ? ''
    : gacha.drawnToday
      ? [gacha.streak > 1 && `${gacha.streak}日つづけて`, gacha.giftDays > 0 && `無料券 ${gacha.giftDays}日分`, 'また明日'].filter(Boolean).join('・')
      : gacha.streak > 0 ? `毎日1回・${gacha.streak}日つづいています` : '毎日1回・今日のぶんがまだです';

  const adGiftDays = gacha?.giftDays ?? 0;
  /**
   * この申し込みで無料券を何日ぶん使うか。**足りないぶんは払ってもらう。**
   * まるごと無料にできる日まで取っておきたい人がいるので、外せるようにしてある。
   */
  // キャンペーン中は広告も無料。**券は使わせない**（どうせ無料なのに減ると、
  // 当たった意味が消える）。サーバー側も同じ判断をしている
  // （app/api/ads/checkout と app/campaign.ts の adsFreeNow）。
  const adsFree = adsFreeNow();
  /** 会費のキャンペーン中か。オファーの言い方を変えるのに使う。 */
  const planFree = campaignRunning();
  const adGiftUse = adUseGift && !adsFree ? Math.min(adGiftDays, adDays) : 0;
  const adChargeDays = adDays - adGiftUse;
  const adFreeByGift = !adsFree && adChargeDays <= 0;

  async function loadAdInfo() {
    const data = await fetch('/api/ads').then((response) => response.ok ? response.json() : null).catch(() => null);
    if (data) setAdInfo(data as AdOffer);
  }

  async function loadGacha() {
    const data = await fetch('/api/gacha').then((response) => response.ok ? response.json() : null).catch(() => null);
    if (data) setGacha(data as GachaView);
  }

  /**
   * 盤や真ん中のボタンを押したとき。
   * **回っていなければ回し、回っていれば止める。** 押すところは1つにする。
   */
  function tapGacha() {
    if (!gacha?.season) return;
    if (!gachaSpinning) { void spinGacha(); return; }
    // 動画のときは「飛ばす」、ルーレットのときは「止める」。
    if (gacha.season.motion !== 'wheel') { skipGachaMotion(); return; }
    // 結果がまだ届いていなくても、押したことは覚えておく。
    gachaStopped.current = true;
    gachaStopAsk.current?.();
  }

  /** ガチャを引く。**当たりを決めるのはサーバー。** 画面は結果を出すだけ。 */
  async function spinGacha() {
    // 運営のアカウントは、今日ぶんを引いたあとも回せる（見た目の確認用）。
    if (gachaSpinning || !gacha || !gacha.season) return;
    if (gacha.drawnToday && !gacha.master) return;
    const season = gacha.season;
    const wheel = season.motion === 'wheel';
    setGachaSpinning(true);
    setGachaCanStop(false);
    gachaStopped.current = false;
    const pressedAt = Date.now();
    // **押した瞬間から回し始める。** 結果を待ってから回すと、押しても
    // 何も起きない時間ができて、押せていないように見える。
    if (wheel) runWheel();
    // **結果を先に受け取る。** ルーレットは結果のコマに止めるので、どこで
    // 止めるかは結果が分からないと決まらない。動画も同じで、最後に「当たり」
    // の札が出るところまで入っているため、はずれた人には手前で切る。
    const data = await fetch('/api/gacha', { method: 'POST' })
      .then((response) => response.json().catch(() => null) as Promise<(GachaView & { error?: string }) | null>)
      .catch(() => null);
    if (!data) {
      stopWheelLoop();
      setGachaSpinning(false);
      setGachaCanStop(false);
      return showToast('通信に失敗しました。時間をおいてお試しください。');
    }
    if (wheel) {
      // 結果が届いても、少しは回っているところを見せる。押した直後に
      // 止められると、回した手ごたえが出ない。
      const left = WHEEL_MIN_SPIN - (Date.now() - pressedAt);
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
      setGachaCanStop(true);
      await waitForWheelStop();
      await landWheel(data.prize?.key ?? '', data.season?.segments ?? season.segments);
    } else {
      const won = Number(data.prize?.days ?? 0) > 0;
      await playGachaMotion(won ? 0 : (season.videoStopAt || 0));
    }
    setGachaSpinning(false);
    setGachaCanStop(false);
    if (data.key) setGacha(data);
    if (data.error) showToast(data.error);
  }

  /**
   * ルーレットを回し始める。だんだん速くして、そのまま回し続ける。
   *
   * **角度はDOMに直接あてる。** 毎コマ setState すると、回っているあいだ
   * じゅう画面を作り直すことになり、下に出ている一覧まで巻き込む。
   */
  function runWheel() {
    const node = gachaWheel.current;
    if (!node) return;
    cancelAnimationFrame(gachaFrame.current);
    // 動きを止める設定の端末では回さない。結果は変わらず、止まる場所だけ出す。
    if (stillWanted()) return;
    let last = performance.now();
    let speed = 0;
    const step = (now: number) => {
      // タブを離れて戻ったときに一気に飛ばないよう、1コマの間隔を抑える。
      const gap = Math.min(0.05, (now - last) / 1000);
      last = now;
      speed = Math.min(WHEEL_SPEED, speed + (WHEEL_SPEED / 0.45) * gap);
      gachaAngle.current = (gachaAngle.current + speed * gap) % 360;
      node.style.transform = `rotate(${gachaAngle.current}deg)`;
      gachaFrame.current = requestAnimationFrame(step);
    };
    gachaFrame.current = requestAnimationFrame(step);
  }

  function stopWheelLoop() {
    cancelAnimationFrame(gachaFrame.current);
    gachaStopAsk.current = null;
  }

  /**
   * STOPが押されるのを待つ。**押されなくても止まる。**
   * 席を立たれたまま回りっぱなしにしない。
   */
  function waitForWheelStop() {
    return new Promise<void>((resolve) => {
      if (gachaStopped.current) return resolve();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        gachaStopAsk.current = null;
        resolve();
      };
      const timer = setTimeout(finish, WHEEL_AUTO_STOP);
      gachaStopAsk.current = finish;
    });
  }

  /**
   * 結果のコマまで回して止める。
   *
   * **止める場所を決めるのは結果のほうで、押した瞬間ではない。**
   * 押した位置で当たりが決まる作りにすると、狙って止められてしまう。
   * ルーレットの類はどれもこの作りになっている。
   */
  function landWheel(prizeKey: string, segments: string[]) {
    stopWheelLoop();
    const node = gachaWheel.current;
    if (!node || !segments.length) return Promise.resolve();
    const span = 360 / segments.length;
    // 同じ賞のコマが何枚もあるので、そのうちの1枚に止める。どれに止めても
    // 出る結果は変わらない（見た目だけの話）。
    const spots = segments.map((key, at) => key === prizeKey ? at : -1).filter((at) => at >= 0);
    const spot = spots.length ? spots[Math.floor(Math.random() * spots.length)] : 0;
    // 毎回きっちり真ん中で止まると作り物に見えるので、コマの中で少しずらす。
    // ずらす幅はコマの半分より内側にして、隣に食い込ませない。
    const slip = (Math.random() - 0.5) * span * 0.56;
    const from = gachaAngle.current;
    const want = (360 - (spot + 0.5) * span - slip) % 360;
    const turns = stillWanted() ? 0 : WHEEL_LAND_TURNS;
    const to = from + turns * 360 + ((((want - from) % 360) + 360) % 360);
    if (!turns) {
      gachaAngle.current = ((to % 360) + 360) % 360;
      node.style.transform = `rotate(${gachaAngle.current}deg)`;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const startedAt = performance.now();
      const step = (now: number) => {
        const done = Math.min(1, (now - startedAt) / WHEEL_LAND_MS);
        // 最後にゆっくり近づける。等速のまま止めると、ぶつかったように見える。
        const eased = 1 - Math.pow(1 - done, 3);
        gachaAngle.current = from + (to - from) * eased;
        node.style.transform = `rotate(${gachaAngle.current}deg)`;
        if (done < 1) { gachaFrame.current = requestAnimationFrame(step); return; }
        gachaAngle.current = ((to % 360) + 360) % 360;
        resolve();
      };
      gachaFrame.current = requestAnimationFrame(step);
    });
  }

  /**
   * 回す演出。**動画があれば流し、無ければ揺れるぶんだけ待つ。**
   *
   * 結果はサーバーでもう決まっているので、ここで待つのは見た目のためだけ。
   *
   * `stopAt` に秒数を渡すと、そこで止める（はずれのとき。当たりの札が
   * 出る前で切る）。0 なら最後まで流す。
   *
   * 動画が流せない端末や壊れたファイルでも**必ず先へ進む**（止まったままに
   * しない）。押せば飛ばせるし、時間切れは12秒。
   */
  function playGachaMotion(stopAt = 0) {
    const video = gachaVideo.current;
    if (!video) return new Promise((resolve) => setTimeout(resolve, 1500));
    return new Promise<void>((resolve) => {
      let done = false;
      const guard = setTimeout(() => finish(), 12000);
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(guard);
        gachaSkip.current = null;
        video?.removeEventListener('ended', finish);
        video?.removeEventListener('timeupdate', watch);
        video?.pause();
        resolve();
      }
      function watch() {
        if (stopAt > 0 && video && video.currentTime >= stopAt) finish();
      }
      // 押したら飛ばせるようにしておく。毎日見るものなので、
      // 待たされるだけの時間にしない。
      gachaSkip.current = finish;
      video.addEventListener('ended', finish);
      video.addEventListener('timeupdate', watch);
      try {
        video.currentTime = 0;
        video.play()?.catch(() => finish());
      } catch { finish(); }
    });
  }

  /** 演出を飛ばす。流している最中に舞台を押したとき。 */
  function skipGachaMotion() {
    gachaSkip.current?.();
  }

  function openAdSettings() {
    setEditingAd('');
    setExtendingAd('');
    setExtendPreview(null);
    setOpenStats('');
    setModal('ads');
  }

  function closeAdSettings() {
    setModal(null);
    setEditingAd('');
    setExtendingAd('');
    setExtendPreview(null);
    setOpenStats('');
    closeAdFlow();
  }

  function startAdFlow(draft?: Partial<AdDraft>) {
    setAdFileName('');
    // 券を使うかどうかは、申し込みごとに決め直す。前回「使わない」にした人が、
    // 次の申し込みでも黙って使わないままになるのを避ける。
    setAdUseGift(true);
    // 投稿から来たときは、見出しと本文を写しておく。
    // 打ち直させない。文言はあとから直せる。
    setAdDraft({ ...emptyAdDraft, ...draft });
    setAdIndustry(getIndustryGroup(stats.industries[0] ?? stats.primaryIndustry ?? '')?.name ?? '');
    setAdStep(0);
    setAdFlow(true);
  }

  function closeAdFlow() {
    setAdFlow(false);
    setAdStep(0);
    setAdFileName('');
    setAdDraft((current) => {
      if (current.imagePreview.startsWith('blob:')) URL.revokeObjectURL(current.imagePreview);
      return emptyAdDraft;
    });
  }

  // カレンダーを開いた時点で、空いている一番近い日を選んでおく。
  useEffect(() => {
    if (modal !== 'ads' || adStart || !nextOpenDay) return;
    const timer = window.setTimeout(() => {
      setAdStart(nextOpenDay.date);
      setAdDays((current) => Math.max(AD_MIN_DAYS, Math.min(current, adInfo?.maxDays ?? 30)));
      setAdEnd(shiftDate(nextOpenDay.date, Math.max(AD_MIN_DAYS, Math.min(30, adInfo?.maxDays ?? 30)) - 1));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [modal, adStart, nextOpenDay, adInfo?.maxDays]);

  async function buyAdSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !adStart) return;
    setBusy(true);
    try {
      // 内容と期間を1回で送る。押さえるのと入稿が同時に済むので、
      // 買ったのに何も出ていない枠ができない。
      const body = new FormData();
      body.set('title', adDraft.title);
      body.set('description', adDraft.description);
      body.set('linkUrl', adDraft.linkUrl);
      body.set('placement', adPlacement);
      body.set('industry', adIndustry);
      body.set('startDate', adStart);
      body.set('days', String(adDays));
      // 券を使うかどうかは会員が決める。**日数はサーバーが数え直す**ので、
      // ここでは「使う／使わない」だけを渡す。
      body.set('useGift', adUseGift ? '1' : '0');
      // 縮小は出す人の端末でやる。Workersでは変換しない。
      if (adDraft.image) body.set('image', await detailImage(adDraft.image));
      const response = await fetch('/api/ads/checkout', { method: 'POST', body });
      const data = await response.json() as { url?: string; free?: boolean; message?: string; error?: string; stripeCode?: string; stripeParam?: string };
      if (data.url) { window.location.assign(data.url); return; }
      // 無料券で足りたときは、支払いを通さずその場で掲載が始まっている。
      if (data.free) {
        if (adDraftId) void fetch(`/api/drafts/${encodeURIComponent(adDraftId)}`, { method: 'DELETE' }).catch(() => undefined);
        setAdDraftId('');
        showToast(data.message || '掲載を始めました。');
        closeAdSettings();
        await Promise.all([loadAdInfo(), ...(SHOW_MEMBER_GACHA ? [loadGacha()] : [])]);
        setBusy(false);
        return;
      }
      // 断られた理由の印を、文言のうしろに小さく足す。運営が原因を持ち帰れる
      // ようにするため（鍵や本文は出ない。Stripeが付ける短い識別子だけ）。
      // 印は**文の先頭**に出す。うしろに付けると、文が長いときに見切れて
      // いちばん知りたいところだけ読めなくなる。
      const hint = [data.stripeCode, data.stripeParam].filter(Boolean).join(' / ');
      showToast(`${hint ? `[${hint}] ` : ''}${data.error || 'お支払い画面を開けませんでした。'}`);
    } catch {
      showToast('通信に失敗しました。時間をおいてお試しください。');
    }
    setBusy(false);
  }

  async function toggleStats(id: string) {
    if (openStats === id) { setOpenStats(''); return; }
    setOpenStats(id);
    setAdStats(null);
    const response = await fetch(`/api/ads/${encodeURIComponent(id)}/stats`);
    if (!response.ok) return showToast('成果を読み込めませんでした。');
    setAdStats(await response.json() as { slot: AdSlot; days: AdDay[] });
  }

  function startEditingAd(ad: AdSlot) {
    setExtendingAd('');
    setExtendPreview(null);
    setExtendDays(1);
    setEditingAd(ad.id);
    setAdFileName('');
    setAdIndustry(ad.industry);
    setAdDraft({ title: ad.title, description: ad.description, linkUrl: ad.linkUrl, image: null, imagePreview: '' });
    // 編集中は申し込み案内もほかの枠も出さない。見出しから読めるよう、シートは先頭に戻す。
    window.setTimeout(() => document.querySelector('.modal-scroll')?.scrollTo({ top: 0 }), 40);
    if (adState(ad).tone === 'past') void loadExtendPreview(ad.id);
  }

  async function loadExtendPreview(id: string) {
    const response = await fetch(`/api/ads/${encodeURIComponent(id)}/extend`);
    const data = await response.json().catch(() => null) as (AdExtendPreview & { error?: string }) | null;
    if (!response.ok || !data) {
      setExtendPreview({ id, startDate: '', endDate: '', placement: '', canExtend: false, reason: data?.error ?? '延長できる日数を確認できませんでした。', extraDaysMax: 0, extraFrom: '', days: [] });
      setExtendDays(0);
      return;
    }
    setExtendPreview(data);
    setExtendDays(data.extraDaysMax > 0 ? 1 : 0);
  }

  async function startExtendingAd(ad: AdSlot) {
    setEditingAd('');
    setExtendingAd(ad.id);
    setExtendPreview(null);
    setExtendDays(1);
    const response = await fetch(`/api/ads/${encodeURIComponent(ad.id)}/extend`);
    const data = await response.json().catch(() => null) as (AdExtendPreview & { error?: string }) | null;
    if (!response.ok || !data) {
      setExtendingAd('');
      return showToast(data?.error ?? '延長できる日数を確認できませんでした。');
    }
    setExtendPreview(data);
    setExtendDays(data.extraDaysMax > 0 ? 1 : 0);
    window.setTimeout(() => document.querySelector('.ad-extend')?.scrollIntoView({ block: 'center' }), 40);
  }

  async function openManagedAd(id: string, mode: 'edit' | 'extend') {
    setPostMenu(null);
    setAdFlow(false);
    setOpenStats('');
    setModal('ads');
    let offer = adInfo;
    if (!offer) {
      const data = await fetch('/api/ads').then((response) => response.ok ? response.json() : null).catch(() => null);
      if (data) {
        offer = data as AdOffer;
        setAdInfo(offer);
      }
    }
    let history = adHistory;
    if (!history) {
      const data = await fetch('/api/ads/history').then((response) => response.ok ? response.json() : null).catch(() => null);
      history = data ? (data as { ads: AdSlot[] }).ads : [];
      setAdHistory(history);
    }
    const ad = offer?.slots.find((item) => item.id === id) ?? history.find((item) => item.id === id);
    if (!ad) return showToast('この広告を開けませんでした。');
    if (mode === 'edit') startEditingAd(ad);
    else void startExtendingAd(ad);
  }

  function chooseAdImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 60 * 1024 * 1024) return showToast('画像が大きすぎます。別の画像をお試しください。');
    setAdFileName(file.name);
    setAdDraft((current) => {
      if (current.imagePreview.startsWith('blob:')) URL.revokeObjectURL(current.imagePreview);
      return { ...current, image: file, imagePreview: URL.createObjectURL(file) };
    });
  }

  async function saveAd(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const body = new FormData();
    body.set('title', adDraft.title);
    body.set('description', adDraft.description);
    body.set('linkUrl', adDraft.linkUrl);
    body.set('industry', adIndustry);
    if (adDraft.image) body.set('image', await detailImage(adDraft.image));
    const response = await fetch(`/api/ads/${encodeURIComponent(id)}`, { method: 'POST', body });
    const result = await response.json() as { error?: string };
    setBusy(false);
    if (!response.ok) return showToast(result.error ?? '保存できませんでした。');
    setEditingAd('');
    setAdFileName('');
    showToast('掲載内容を保存しました。');
    await fetch('/api/ads').then((r) => r.ok ? r.json() : null).then((data) => { if (data) setAdInfo(data as AdOffer); }).catch(() => {});
    setAdHistory(null);
    await refreshBoard();
  }

  async function saveAdExtend(id: string) {
    if (busy || !extendPreview?.canExtend) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/ads/${encodeURIComponent(id)}/extend`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ extraDays: extendDays }),
      });
      const data = await response.json() as { url?: string; free?: boolean; message?: string; error?: string };
      if (data.url) { window.location.assign(data.url); return; }
      if (!response.ok) return showToast(data.error ?? '延長できませんでした。');
      setExtendingAd('');
      setEditingAd('');
      setExtendPreview(null);
      showToast(data.message || '掲載期間を延長しました。');
      await loadAdInfo();
      setAdHistory(null);
      await refreshBoard();
    } catch {
      showToast('通信に失敗しました。時間をおいてお試しください。');
    } finally {
      setBusy(false);
    }
  }

  async function startBilling(plan: Plan) {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan, cycle: planCycle }),
      });
      const data = await response.json() as { url?: string; error?: string; stripeCode?: string; stripeParam?: string };
      if (data.url) { window.location.assign(data.url); return; }
      // 断られた理由の印を**文の先頭**に出す。うしろに付けると、文が長いときに
      // 見切れて、いちばん知りたいところだけ読めなくなる。
      // 出るのはStripeが付ける短い識別子だけで、鍵も本文も出ない。
      const hint = [data.stripeCode, data.stripeParam].filter(Boolean).join(' / ');
      showToast(`${hint ? `[${hint}] ` : ''}${data.error || 'お支払い画面を開けませんでした。'}`);
    } catch {
      showToast('通信に失敗しました。時間をおいてお試しください。');
    }
    setBusy(false);
  }

  function openNeed(need: BoardRequest) {
    if (!need.sample) setViewedHistory((current) => {
      const ids = current?.key === historyStorageKey ? current.ids : [];
      return { key: historyStorageKey, ids: [need.id, ...ids.filter((id) => id !== need.id)].slice(0, 12) };
    });
    setSelected(need);
    setModal('detail');
  }

  function toggleFavorite(need: BoardRequest) {
    const isFavorite = favoriteIds.includes(need.id);
    setFavoriteIds((current) => isFavorite ? current.filter((id) => id !== need.id) : [need.id, ...current]);
    showToast(isFavorite ? 'お気に入りから外しました。' : 'お気に入りに保存しました。');
  }

  /** 掲示板のカード。**探す**と**おすすめ**で同じものを出すため、1か所に置く。 */
  /**
   * 一覧のカード。**1画面に4件入る高さに収めてある。**
   *
   * もとは1件で画面のほとんどを埋めていて、次の投稿があることに気づけなかった。
   * 掲示板は「並んでいるものを見比べる」場所なので、1件を厚くするより
   * **見比べられる数**のほうが大事。詳しい内容・年商・オファーのボタンは、
   * 押して開いた先（詳細）に置いてある。
   */
  /** いま効いている絞り込みの数。閉じていても効いていることが分かるように出す。 */
  const activeFilterCount = [statusFilter !== 'open', regionFilter !== 'all', industryFilter !== 'all', budgetFilter !== 'all', requestKeyword.trim() !== '']
    .filter(Boolean).length;
  const activeMemberFilterCount = [memberKeyword.trim() !== '', memberPrefecture !== 'all', memberIndustry !== 'all']
    .filter(Boolean).length;

  const needCard = (need: BoardRequest) => {
    const coverIndustry = need.industryTags[0] || 'その他';
    const coverGroup = getIndustryGroup(coverIndustry)?.name ?? 'その他';
    return (
      <article className={isOpenRequest(need) ? 'need-card board-listing-card' : 'need-card board-listing-card closed'} key={need.id} onClick={() => openNeed(need)}>
        <div className="need-row">
          <div className="need-main">
            <div className="card-topline"><span className="need-badges"><span className={`kind ${workBadge(need.workIntent).className}`}>{workBadge(need.workIntent).label}</span>{need.sample && <span className="kind is-sample">サンプル</span>}{/* 募集が終わったものには付けない。「NEW」と「募集終了」が並ぶと、どちらを信じるか分からない。 */}{isNewPost(need.createdAt) && isOpenRequest(need) && <span className="kind is-new">NEW</span>}</span></div>
            <h3><button type="button" className="need-title-button" onClick={(event) => { event.stopPropagation(); openNeed(need); }}>{need.title}</button></h3>
            {/* **本文は一覧に出さない。** 1行に切り詰めた説明はどれも似た書き出しに
                なって読み分けられず、そのぶん高さだけが増える。見出しと予算で
                選んでもらい、中身は開いた先で読む。
                予算・エリア・業種も1行にまとめる。3つの箱に分けると、それだけで
                カード1枚ぶんの高さになってしまう。あふれた業種は詳細で見られる。 */}
            <p className="need-facts"><b>{budgetText(need)}</b><span>{need.area || 'エリア指定なし'}</span>{need.industryTags.slice(0, 2).map((industry) => <em key={industry}>{industry}</em>)}</p>
          </div>
          {/* 写真がなくても右上の枠は空ける。アプリの一覧と同じデフォルト画像を出す。 */}
          {need.thumbUrl
            ? <img className="need-thumb-mini" src={need.thumbUrl} alt="" loading="lazy" decoding="async" />
            : <span className="need-thumb-mini need-thumb-fallback" aria-hidden="true"><IndustryIcon group={coverGroup} /><small>{coverIndustry}</small></span>}
        </div>
        <div className="need-foot">
          <Avatar src={need.authorAvatarUrl} name={need.authorName} className="member-avatar" />
          <p><b>{need.authorName}</b><small>{need.authorCompany || '会社名未設定'}</small></p>
          {/* 募集状況とハートは、サムネイルの真下・投稿者行の右端に置く。 */}
          <span className="card-top-actions"><span className={isOpenRequest(need) ? 'deadline' : 'deadline ended'}>{listingCardStatusLabel(need)}</span><button className={favoriteIds.includes(need.id) ? 'card-heart active' : 'card-heart'} aria-label={favoriteIds.includes(need.id) ? 'お気に入りから外す' : 'お気に入りに保存'} onClick={(event) => { event.stopPropagation(); toggleFavorite(need); }}>♥</button></span>
        </div>
      </article>
    );
  };

  function showHome() {
    setModal(null);
    setActiveTab('home');
    scrollBoardToTop();
  }

  function showRecommend() { goTab('recommend'); }

  /** 個別メッセージの一覧。下のメニューの「メッセージ」。 */
  function showMessages() {
    setModal(null);
    // 一覧は activeTab が変わったところで読み直される。ここでは呼ばない。
    setActiveTab('messages');
    scrollBoardToTop();
  }

  /**
   * 一覧から、そのやり取りをその場で開く。
   *
   * **案件の詳細へは飛ばさない。** 見たいのは相手との話であって、
   * 案件の説明ではない。押したら会話がそのまま出る、という1つの動きにする。
   */
  /**
   * やり取りを**自分の一覧から**消す。相手の一覧はそのまま残る。
   * 相手から新しく届けば、また一覧に戻る（サーバー側で判断している）。
   */
  async function confirmHideThread() {
    const target = hidingThread;
    if (!target || busy) return;
    setBusy(true);
    const response = await fetch('/api/messages', {
      method: 'DELETE', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: target.key }),
    });
    setBusy(false); setHidingThread(null);
    if (!response.ok) return showToast('消せませんでした。時間をおいてお試しください。');
    const data = await response.json() as { threads?: MessageThread[]; unread?: number };
    setThreads(data.threads ?? []);
    setUnreadMessages(data.unread ?? 0);
    if (messagePins.includes(target.key)) {
      const next = messagePins.filter((key) => key !== target.key);
      setMessagePins(next);
      try { localStorage.setItem(messagePinStorageKey(stats.memberId), JSON.stringify(next)); } catch { /* 一覧からは消せている */ }
    }
    showToast('一覧から消しました。相手のやり取りはそのまま残ります。');
  }

  function openThread(thread: MessageThread) {
    // まだ1通も無いやり取り（これから話しかけるとき）は key が空。
    // 読んだ記録を書くものが無いので、そのまま開くだけにする。
    if (thread.key) markRead(thread.key);
    resumeThreadRef.current = false;
    setOpenChat(thread);
    setModal('thread');
  }

  function closeOverlay() {
    if (resumeThreadRef.current && openChat) {
      resumeThreadRef.current = false;
      setMemberProfile(null);
      setSelected(null);
      setAdDetail(null);
      setModal('thread');
      return;
    }
    setModal(null);
  }

  function threadSubjectAction(thread: MessageThread) {
    if (thread.kind === 'intro') {
      const need = requests.find((item) => item.id === thread.requestId);
      return need ? () => { resumeThreadRef.current = true; openNeed(need); } : undefined;
    }
    if (thread.kind === 'ad') {
      const ad = ads.find((item) => item.id === thread.requestId);
      return ad ? () => { resumeThreadRef.current = true; setAdDetail(ad); setModal('adDetail'); } : undefined;
    }
    return undefined;
  }

  /**
   * その会員にじかに話しかける。**すでに話しているなら、その続きを開く。**
   * 新しく作ると、同じ相手との話が2本に見えてしまう。
   */
  // Event handoff opens a draft conversation or profile; it never sends a message.
  useEffect(()=>{
    const controller=new AbortController();let alive=true;
    const q=new URLSearchParams(window.location.search),target=q.get('contact')||q.get('member');
    if(target&&target.length<=160&&/^[a-zA-Z0-9_-]+$/.test(target)){
      void fetch(`/api/members/${encodeURIComponent(target)}`,{signal:controller.signal}).then(async response=>{
        if(!response.ok)throw new Error();
        const member=await response.json() as MemberProfile;if(!alive)return;
        if(q.has('contact'))messageMember(member);
        else {setMemberProfile(member);setMemberLoading(false);}
      }).catch(()=>{if(alive){setModal(null);setMemberLoading(false);showToast(q.has('contact')?'この会員には現在連絡できません。':'この会員のプロフィールを開けませんでした。');}});
    }else if(q.get('action')==='post'){
      const eventId=q.get('meeting');
      if(eventId&&/^[a-zA-Z0-9-]+$/.test(eventId))void fetch(`/api/meeting/${encodeURIComponent(eventId)}?mine=1`,{signal:controller.signal}).then(async response=>{
        if(!response.ok)throw new Error();const data=await response.json() as {answer:{need:string}};
        if(alive){setMeetingDraft(data.answer.need);setRequestDetail(!!data.answer.need);}
      }).catch(()=>{if(alive)showToast('希望を読み込めませんでした。募集内容を入力してください。');});
    }
    return()=>{alive=false;controller.abort();};
  // The destination initializes on the server; this effect only loads its data.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  function messageMember(member: { id: string; displayName: string; company: string; avatarUrl: string }) {
    const chatId = `dm:${member.id}`;
    const existing = threads.find((thread) => thread.chatId === chatId);
    setModal(null);
    setMemberProfile(null);
    openThread(existing ?? {
      // まだ1通も無いので、読んだ記録に使う名前は要らない（送れば付く）。
      key: '', kind: 'dm', chatId, requestId: '', title: '', locked: false,
      partnerId: member.id, partnerName: member.displayName,
      partnerCompany: member.company, partnerAvatarUrl: member.avatarUrl,
      lastBody: '', lastAt: '', unread: 0,
      offer: { kind: 'referral', body: '', at: '', mine: false },
    });
  }

  function showSearch(industry = industryFilter) {
    setModal(null);
    setIndustryFilter(industry);
    setActiveTab('search');
    scrollBoardToTop();
  }

  /** ランク・プラン・招待・広告のページ。下のメニューの「マイページ」。 */
  function showMyPage() {
    setModal(null);
    setActiveTab('mypage');
    scrollBoardToTop();
  }

  /** マイページの中の画面へ移る。どのタイルからも同じ道を通す。 */
  function showOwnProfile() {
    showMyPage();
    void openMember(stats.memberId);
  }

  function goTab(tab: MyTab) {
    setModal(null);
    if (tab === 'recommend-members' && activeTab !== tab) setMemberRecommendations(null);
    setActiveTab(tab);
    scrollBoardToTop();
  }

  function showMyPosts() { goTab('posts'); }

  /** プロフィールを入力するページ。入口は右上の顔写真だけ。 */
  /**
   * プロフィール設定を開く。
   *
   * `focus` を渡すと、その欄まで送る。**「業種を選んでください」と言われた人を
   * ページの先頭に置き去りにしない。** 長い設定ページなので、どこを直せばよいか
   * 分からないまま閉じられてしまう。
   */
  function showProfileSettings(focus = '') {
    setModal(null);
    setActiveTab('profile');
    setProfileFocus(focus);
    if (!focus) scrollBoardToTop();
  }

  // 広告は出す場所で分かれる。バナーはカルーセル、一覧は掲示板の先頭。
  const bannerAds = useMemo(() => ads.filter((ad) => (ad.placement || DEFAULT_PLACEMENT) === 'banner'), [ads]);
  // 掲示板の上位。業種を狙った広告は、その大分類を見ているときだけ出す。
  // 狙っていない広告（industry が空）は、どの一覧でも先頭に出る。
  /**
   * マイページのタイル。**それぞれが下層ページの入口**で、マイページ自体には
   * 中身を並べない。全部を1枚に積むと、下の欄が遠くなって使われなくなる。
   */
  const mypageTiles = [
    { key: 'offers', icon: <OfferIcon className="mypage-glyph" />, label: 'オファー', badge: introCounts.received, note: introCounts.sent ? `出したオファーあり` : '', go: () => goTab('offers') },
    { key: 'posts', icon: <PostsIcon className="mypage-glyph" />, label: '自分の投稿', badge: 0, note: '', go: () => goTab('posts') },
    { key: 'blogs', icon: <PostsIcon className="mypage-glyph" />, label: '活動ブログ', badge: 0, note: '下書き・投稿管理', go: () => openSocial({kind:'mine'}) },
  ];

  // 出しすぎない歯止め。枠を押さえるときは日ごとに3件までしか通さないので
  // 普通はここに4件以上来ない。ただし**業種を狙った広告と全業種の広告が
  // 混ざる**ので、数え方が変わったときに一覧の先頭がPRだらけになりうる。
  // どの業種を見ていても、絞り込まなくても、出るのは先頭3件まで。
  //
  // 当てる相手は**登録業種**（myIndustryGroups）。いま絞り込んでいる業種も足す。
  // その業種を見に行っている人には、その業種の広告が出たほうが合っているため。
  const listAds = useMemo(() => {
    const lookingAt = getIndustryGroup(industryFilter)?.name ?? '';
    const listed = ads.filter((ad) => ad.placement === 'list');
    const fits = (ad: AdSlot) => Boolean(ad.industry) && (myIndustryGroups.has(ad.industry) || ad.industry === lookingAt);
    const ordered = [...(mounted ? shuffle(listed) : listed)].sort((a, b) => Number(fits(b)) - Number(fits(a)));
    return ordered.slice(0, placementSlots('list'));
  }, [ads, industryFilter, myIndustryGroups, mounted]);

  // 出稿された広告を先に置く。お金をいただいている枠なので、いちばん先に目に入る場所に出す。
  // 並びは開くたびに入れ替える。同じ月に出した人へ均等に順番が回るようにするため。
  //
  // そのうえで、**業種が合うものを先に回す**。ここでやるのは並べ替えだけで、
  // 合わないものを**外しはしない**。バナーの値打ちは「開けば全員が見る」ことで、
  // 「10枠が5秒ずつ」と約束している以上、見せる相手を減らしてはいけない。
  // 1周30秒を最後まで見ない人のほうが多いので、順番を寄せるだけでよく効く。
  // sort は安定なので、寄せたあとも組の中の入れ替え（shuffle）は保たれる。
  const slides = useMemo(() => {
    const fits = (ad: AdSlot) => Boolean(ad.industry) && myIndustryGroups.has(ad.industry);
    const ordered = [...(mounted ? shuffle(bannerAds) : bannerAds)].sort((a, b) => Number(fits(b)) - Number(fits(a)));
    return ordered.map((ad) => ({ alt: `${ad.memberName}さんの広告「${ad.title}」`, ad }));
  }, [bannerAds, myIndustryGroups, mounted]);
  const activeCarouselIndex = slides.length ? Math.min(carouselIndex, slides.length - 1) : 0;
  const slide = slides[activeCarouselIndex];
  const bannerSwipe = useBannerSwipe((direction) => {
    if (slides.length < 2) return;
    // ドットで選んだときと同じく、自分で選んだバナーは読み終わるまで止めておく。
    setCarouselPaused(true);
    setCarouselIndex((index) => (Math.min(index, slides.length - 1) + direction + slides.length) % slides.length);
  });

  // 広告は自分から送らないと見てもらえないので、一定の間隔で次へ送る。
  // 枚数は広告の数で変わるため、必ず slides.length で折り返すこと（固定の数にしない）。
  // ホームを見ているあいだだけ動かす。自分で送った人は、そこで止める。
  useEffect(() => {
    if (activeTab !== 'home' || slides.length < 2 || carouselPaused || bannerSwipe.interacting) return;
    const timer = window.setInterval(() => setCarouselIndex((index) => (Math.min(index, slides.length - 1) + 1) % slides.length), AD_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [activeTab, slides.length, carouselPaused, bannerSwipe.interacting]);

  // 見られた数は、同じ広告につき1日1回だけ数える。掲示板を開くたびに書くと
  // D1の書き込み回数が読めなくなるので、間引きはここ（端末側）で済ませる。
  useEffect(() => {
    const ad = slide?.ad;
    if (!ad || activeTab !== 'home') return;
    const today = new Date().toISOString().slice(0, 10);
    const key = `${adSeenStorageKey}:${today}`;
    let seen: string[] = [];
    try { seen = JSON.parse(window.localStorage.getItem(key) ?? '[]') as string[]; } catch { seen = []; }
    if (seen.includes(ad.id)) return;
    try {
      window.localStorage.setItem(key, JSON.stringify([...seen, ad.id]));
      // 日付が変わったら前の日のぶんは消す。localStorageを増やし続けないため。
      for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
        const name = window.localStorage.key(index) ?? '';
        if (name.startsWith(`${adSeenStorageKey}:`) && name !== key) window.localStorage.removeItem(name);
      }
    } catch { /* 保存できない設定でも、数えられないだけで表示は続ける */ }
    trackAd({ views: [ad.id] });
  }, [slide, activeTab]);

  /** 掲示板の上位に出している広告を押したとき。数え方はバナーと同じ。 */
  function openListAd(ad: AdSlot) {
    trackAd({ clicks: [ad.id] });
    if (ad.linkUrl) window.open(ad.linkUrl, '_blank', 'noopener,noreferrer');
    // リンクを入れていない広告は、押しても行き先が無かった。オファーの入口にする。
    else openAdIntroduction(ad);
  }

  // 掲示板を開いているあいだ、上位の広告も見られた数を数える。
  // 間引き方はバナーと同じ（同じ広告は1日1回まで）。
  useEffect(() => {
    if (activeTab !== 'search' || !listAds.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const key = `${adSeenStorageKey}:${today}`;
    let seen: string[] = [];
    try { seen = JSON.parse(window.localStorage.getItem(key) ?? '[]') as string[]; } catch { seen = []; }
    const fresh = listAds.filter((ad) => !seen.includes(ad.id)).map((ad) => ad.id);
    if (!fresh.length) return;
    try { window.localStorage.setItem(key, JSON.stringify([...seen, ...fresh])); } catch { /* 数えられないだけ */ }
    trackAd({ views: fresh });
  }, [activeTab, listAds]);

  function openCurrentBanner() {
    const ad = slide?.ad;
    if (ad) {
      // **押したら、まず広告の中身を開く。** 以前はここで外部リンクへ飛ばすか、
      // オファーの入力へ直行していた。飛ばされる側は何の広告か分からないまま
      // 別のサイトへ出てしまうし、オファー直行は気が早い。1枚はさむ。
      trackAd({ clicks: [ad.id] });
      setAdDetail(ad);
      setModal('adDetail');
      return;
    }

  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    const form = event.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    const response = await fetch('/api/feedback', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ category: raw.category, body: raw.body }),
    });
    const result = await response.json() as { error?: string }; setBusy(false);
    if (!response.ok) return showToast(result.error ?? '送信できませんでした。');
    form.reset(); setFeedbackSent(true); showToast('ありがとうございます。いただいたご意見は必ず読みます。');
  }

  async function loadSurveys() {
    const response = await fetch('/api/matching-survey');
    if (!response.ok) throw new Error('アンケートを読み込めませんでした。');
    const payload = await response.json() as { surveys: MatchingSurvey[] };
    setSurveys(payload.surveys ?? []);
  }

  async function submitSurvey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    const form = event.currentTarget;
    const raw = Object.fromEntries(new FormData(form));
    const response = await fetch('/api/matching-survey', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: raw.title, details: raw.details, industryTags: surveyIndustries }),
    });
    const result = await response.json() as { error?: string }; setBusy(false);
    if (!response.ok) return showToast(result.error ?? '送信できませんでした。');
    form.reset(); setSurveyIndustries([]); await loadSurveys();
    showToast('運営へ届きました。ご希望に近い会員から候補を探します。');
  }

  async function closeSurvey(id: string) {
    setBusy(true);
    const response = await fetch('/api/matching-survey', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ closeId: id }),
    });
    setBusy(false);
    if (!response.ok) return showToast('終了できませんでした。');
    await loadSurveys(); showToast('この募集を終了しました。');
  }

  useEffect(() => {
    if (modal !== 'keywordSettings' || surveys !== null) return;
    let alive = true;
    fetch('/api/matching-survey')
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return await response.json() as { surveys?: MatchingSurvey[] };
      })
      .then((payload) => { if (alive) setSurveys(payload.surveys ?? []); })
      .catch(() => { if (alive) setSurveys([]); });
    return () => { alive = false; };
  }, [modal, surveys]);

  async function submitRequestReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || reportBusy) return;
    const form = new FormData(event.currentTarget);
    setReportBusy(true);
    try {
      const response = await fetch(`/api/requests/${selected.id}/report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: form.get('reason'), details: form.get('details') }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || '異議申し立てを送れませんでした。');
      setReportSent(true);
      showToast('異議申し立てを運営へ送りました。');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '異議申し立てを送れませんでした。');
    } finally {
      setReportBusy(false);
    }
  }

  async function copyInviteLink() {
    if (!referral) return;
    try {
      await navigator.clipboard.writeText(referral.url);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2600);
    } catch {
      showToast('コピーできませんでした。リンクを長押しして選択してください。');
    }
  }

  function toggleIndustry(value: string, selected: string[], setSelected: (values: string[]) => void, max: number) {
    if (selected.includes(value)) return setSelected(selected.filter((item) => item !== value));
    if (selected.length >= max) return showToast(`業種タグは${max}個まで選択できます。`);
    setSelected([...selected, value]);
  }

  /**
   * 下のメニューで、いまどこにいるか。
   *
   * **青くするのは必ず1つだけ。** 広告はモーダルで開くので、開いている
   * あいだも下にいたタブ（メッセージなど）が光ったままになり、2つ青く
   * 見えていた。ここで1つに決めてから配る。
   */
  const topTab = isHomeBoardTab(activeTab) ? activeTab : null;
  const navHere = modal === 'ads' ? 'ads' : topTab ? 'home'
    : activeTab === 'search' || activeTab === 'messages' || activeTab === 'feed' ? activeTab : 'mypage';
  function openSocial(view: SocialView) { setSocialView(view); goTab('feed'); }
  function socialAction(action:'post'|'blog'|'search'|'findblog'|'member'|'drafts') {
    if(action==='post') { openRequest(); return; }
    if(action==='search'||action==='member') { setSearchMode(action==='search'?'requests':'members'); showSearch(); return; }
    openSocial({kind:action==='blog'?'editor':action==='findblog'?'search':'mine'});
  }

  // 画面に貼りつくもの（下のメニュー・モーダル・トースト）は app-shell の**外**に置く。
  // app-shell は角を丸めるために overflow を持っていて、**iOS Safari では
  // overflow を持つ親が position:fixed の子まで巻き込んで切り取る。** 中に入れると、
  // メニューがページの下端に取り残されて、画面の底から浮いて見えていた。
  return (<>
    <main className="app-shell" id="home">
      <header className="mobile-header">
        <button className="mobile-brand" onClick={showHome}><BrandMark /><b>{serviceName}</b></button>
        {/* 「こんにちは 〇〇さん」は毎回同じことしか言わないので、その幅を
            「探す」に譲った。下のメニューが1つ減る。

            **虫眼鏡だけにしない。** 記号だけで意味が伝わるのは、そういう画面に
            慣れている人だけ。名前を添えて、押せるものだと分かる形にしてある
            （下のメニューを5つとも「絵＋名前」に揃えたのと同じ理由）。 */}
        <div className="header-tools">
          <button className={`header-search${activeTab === 'home' ? ' is-borderless' : ''}${navHere === 'search' ? ' active' : ''}`} onClick={() => {setSearchMode('requests');showSearch()}}>
            <SearchIcon /><small>案件を探す</small>
          </button>
          <button className="header-profile" onClick={() => void openMember(stats.memberId)} aria-label="プロフィールを見る">
            <Avatar src={stats.avatarUrl} name={shownName} className="mini-avatar" />
          </button>
        </div>
      </header>

      {topTab && <HomeBoardTabs active={topTab} onSelect={goTab} />}

      {activeTab === 'home' ? <div className="home-dashboard" {...panelProps('home')}>
        {/* 届いたオファーは、この場でいちばん大事な知らせ。**広告より上に置く。**
            1件なら、そのやり取りへ直に入る。何件もあるときは一覧へ送る。
            どちらも開けば既読になるので、この知らせはひとりでに引っ込む。 */}
        {newOffers.length > 0 && <button className="offer-alert"
          onClick={() => (newOffers.length === 1 ? openThread(newOffers[0]) : showMessages())}>
          <span className="offer-alert-mark" aria-hidden="true">✉</span>
          <span className="offer-alert-copy">
            <b>オファーが届いています！</b>
            <small>{newOffers.length === 1
              ? `${newOffers[0].partnerName}さんから「${newOffers[0].title}」へ`
              : `まだ開いていないオファーが${newOffers.length}件あります`}</small>
          </span>
          <i aria-hidden="true">{newOffers.length === 1 ? '見る' : `${newOffers.length}件`}</i>
        </button>}

        {slide && <section className="hero-carousel" aria-label={`${serviceName}の広告`}>
          <div className="hero-swipe-area" {...bannerSwipe.handlers}>
          <button key={slide.ad.id} className="hero-image-slide is-ad" onClick={openCurrentBanner} aria-label={`${slide.alt}を開く`}>
            <AdBanner ad={{ title: slide.ad.title, description: slide.ad.description, imageUrl: slide.ad.imageUrl, by: slide.ad.memberCompany || slide.ad.memberName }} />
          </button>
          </div>
          {slides.length > 1 && <div className="carousel-dots" aria-label="バナーを切り替える">{slides.map((entry, index) => <button key={entry.ad.id} aria-label={`${index + 1}枚目（広告）`} className={`${activeCarouselIndex === index ? 'active' : ''} is-ad`} onClick={() => { setCarouselPaused(true); setCarouselIndex(index); }} />)}</div>}
        </section>}

        <SocialFeaturesShelf onOpen={id=>openSocial(id?{kind:'feature',id}:{kind:'features'})}/>

        <section className="home-listing">
          <div className="home-section-heading"><div><h2>{recommendFallback ? '募集中の案件' : 'あなたにおすすめの案件'}</h2><p>{recommended.length ? `${Math.min(recommended.length, 10)}件` : 'まだありません'}</p></div><button onClick={recommendFallback ? () => showSearch() : showRecommend}>もっと見る</button></div>
          {!recommendFallback ? null : <p className="home-shelf-note">{!hasRecommendationFilters ? '業種やキーワードを登録すると、関係のある案件がここに並びます。' : '条件に合う、ほかの会員の募集中の案件はまだありません。かわりに募集中のものを並べています。'}</p>}
          {recommended.length ? <div className="home-request-grid">{recommended.slice(0, 10).map((need) => <HomeRequestCard key={need.id} grid need={need} favorite={favoriteIds.includes(need.id)} onOpen={() => openNeed(need)} onFavorite={() => toggleFavorite(need)} />)}</div>
            : <div className="home-empty"><span>♡</span><div><b>{ownMatching > 0 ? 'いまは、ご自身の投稿だけです' : 'まだ募集中の案件がありません'}</b><p>{ownMatching > 0 ? `選んだ業種に合う案件は${ownMatching}件ありますが、すべてご自身の投稿です。ここにはオファーできる相手だけを並べるため、ご自身の分は出しません。ほかの会員が投稿すると並びます。` : 'ほかの会員が案件を投稿すると、ここに並びます。'}</p></div><button onClick={recommendFallback ? () => showSearch() : showRecommend}>探してみる</button></div>}
          {recommended.length > 10 && <button type="button" className="home-more" onClick={recommendFallback ? () => showSearch() : showRecommend}>もっと見る</button>}
        </section>

        {/* ガチャの入口。**閲覧履歴の上に置く。** おすすめを見たあと、
            まだ下まで進む前のところ。いちばん下だと、毎日引いてもらうものが
            毎日スクロールの先になる。
            **その日に開いている回があるときだけ出る。**
            終わったら何も残らないので、引き忘れた人に「終わったもの」を
            見せ続けることにならない。
            横長の画像（1200×400）を置ける。画像が無い・読めないときは、
            色と文字だけの帯になる（そのままでも成り立つ形にしてある）。 */}
        {SHOW_MEMBER_GACHA && gacha?.season && <section className="gacha-section">
          {/* 引き終わると帯を落ち着かせる。**運営は何度でも回せる**ので、
              落とさない（回せるのに「終わった」見た目にしない）。 */}
          <button className={`gacha-wide is-${gacha.season.theme}${gacha.drawnToday && !gacha.master ? ' is-done' : ''}${gachaArtOk ? ' has-art' : ''}`}
            onClick={() => setModal('gacha')}>
            {gacha.season.image && gachaArtOk && <img src={gacha.season.image} alt="" loading="lazy" decoding="async"
              onError={() => setGachaArtOk(false)} />}
            {/* **画像があるときは、絵の上に何も重ねない。** 用意されたバナーは
                下の帯まで文字が入っていて、そこに札を重ねると隠れてしまう。
                日ごとに変わるひとことは、バナーの下に置く。 */}
            {!gachaArtOk && <span className="gacha-wide-copy">
              <b>{gacha.drawnToday ? `今日は${gacha.prize?.label ?? '引き終わりました'}` : gacha.season.name}</b>
              <small>{gachaStatusLine}</small>
            </span>}
          </button>
          {gachaArtOk && <p className="gacha-section-note">{gachaStatusLine}</p>}
        </section>}

        <HomeShelf title="閲覧履歴" count={viewedRequests.length} emptyTitle="まだ閲覧履歴がありません" emptyText="案件を開くと、ここからすぐ見返せます。" onMore={() => goTab('history')}>
          {viewedRequests.map((need) => <HomeRequestCard key={need.id} need={need} favorite={favoriteIds.includes(need.id)} onOpen={() => openNeed(need)} onFavorite={() => toggleFavorite(need)} />)}
        </HomeShelf>

        <section className="home-listing">
          <div className="home-section-heading"><div><h2>案件一覧</h2></div><span>{requests.length}件</span></div>
          <div className="home-request-grid">{requests.slice(0, homeVisibleCount).map((need) => <HomeRequestCard key={need.id} grid need={need} favorite={favoriteIds.includes(need.id)} onOpen={() => openNeed(need)} onFavorite={() => toggleFavorite(need)} />)}</div>
          {homeVisibleCount < requests.length && <p className="home-shelf-note">下へ進むと、続きの案件が表示されます。</p>}
        </section>


      </div> : activeTab === 'search' ? <section className="mobile-board search-page" id="board">
        {/* 探しているものが2通りあるので、先に分ける。仕事の一覧に会員が
            混ざっていると、どちらを探しているときも余計なものが目に入る。 */}
        <div className="search-tabs" role="tablist" aria-label="何を探すか">
          <button role="tab" aria-selected={searchMode === 'requests'} className={searchMode === 'requests' ? 'selected' : ''}
            onClick={() => setSearchMode('requests')}>仕事を探す</button>
          <button role="tab" aria-selected={searchMode === 'members'} className={searchMode === 'members' ? 'selected' : ''}
            onClick={() => setSearchMode('members')}>人を探す</button>
        </div>

        {searchMode === 'members' ? <>
          <div className="section-title"><div><p>MEMBERS</p><h2>人を探す</h2></div><span>{members ? `${members.length}人` : '…'}</span></div>
          <p className="member-search-lead">名前・会社・業種・紹介文などで会員を探せます。押すと、その方のプロフィールと<b>いま出している案件</b>が見られます。そのまま<b>メッセージ</b>も送れます。</p>
          <label className="search-keyword"><span>キーワードで探す</span>
            <input value={memberKeyword} onChange={(event) => setMemberKeyword(event.target.value)}
              maxLength={40} placeholder="名前・会社・業種・紹介文・読み" /></label>
          <details className="member-filters">
            <summary>絞り込む{activeMemberFilterCount > 0 && <i>{activeMemberFilterCount}</i>}<span aria-hidden="true">▾</span></summary>
            <div className="member-filters-body">
            <label><span>エリア</span><select value={memberPrefecture} onChange={(event) => setMemberPrefecture(event.target.value)}>
              <option value="all">全国</option>
              {regions.map((region) => <optgroup label={region.name} key={region.name}>
                {region.prefectures.map((prefecture) => <option value={prefecture} key={prefecture}>{prefecture}</option>)}
              </optgroup>)}
            </select></label>
            <label><span>業種</span><select value={memberIndustry} onChange={(event) => setMemberIndustry(event.target.value)}>
              <option value="all">すべての業種</option>
              {industryGroups.map((group) => <optgroup label={group.name} key={group.name}>
                <option value={group.name}>{group.name}すべて</option>
                {group.children.map((child) => <option value={child} key={child}>{child}</option>)}
              </optgroup>)}
            </select></label>
            {activeMemberFilterCount > 0 && <button type="button" className="member-filter-clear" onClick={() => { setMemberKeyword(''); setMemberPrefecture('all'); setMemberIndustry('all'); }}>条件をクリア</button>}
            </div>
          </details>
          <div className="member-card-list">
            {members === null ? <p className="messages-loading">読み込んでいます…</p>
              : !members.length ? <div className="empty"><b>条件に合う方が見つかりません</b><span>絞り込みを外すと、ほかの会員が並びます。</span></div>
              : members.map((member) => <div className="member-card" key={member.id}>
                {/* カードの中にボタンを2つ置くので、外側は div にする
                    （button の中に button は置けない）。 */}
                <button className="member-card-open" onClick={() => openMember(member.id)}>
                  <Avatar src={member.avatarUrl} name={member.displayName} className="member-avatar" />
                  <span className="member-card-main">
                    <b>{member.displayName}{member.mine && <em>あなた</em>}</b>
                    <small>{member.positionTitle && `${member.positionTitle}｜`}{member.company || '会社名未設定'}</small>
                    <span className="member-card-tags">
                      {member.industries.map((industry) => <i key={industry}>{industry}</i>)}
                      {member.businessArea && <i>{member.businessArea}</i>}
                    </span>
                  </span>
                  <span className="member-card-side">
                    {/* 紋章は細かい絵なので、この大きさでは読めない。名前で出す。 */}
                    <i className={`member-rank rank-${member.rank.toLowerCase()}`}>{member.rank}</i>
                    {member.openRequests > 0 && <em>案件 {member.openRequests}件</em>}
                  </span>
                </button>
                {/* **一覧からそのまま話しかけられるようにする。** プロフィールを
                    開いてから、では1つ遠い。自分あてには出さない。 */}
                {!member.mine && <button className="member-card-msg" onClick={() => messageMember(member)}>
                  メッセージを送る
                </button>}
              </div>)}
          </div>
        </> : <>
        <div className="section-title"><div><p>REQUESTS</p><h2>{industryFilter === 'all' ? '仕事の掲示板' : industryFilter}<button type="button" className="info-button" onClick={() => setModal((current) => current === 'categories' ? null : 'categories')} aria-label={modal === 'categories' ? '投稿の種類の説明を隠す' : '仕事を出す・仕事を探すの違いを見る'} aria-expanded={modal === 'categories'}>i</button></h2></div><span>{shown.length}件</span></div>
        {modal === 'categories' && <div className="category-guide-card">
          <div className="category-guide-card-head"><b>投稿の種類</b><button type="button" className="category-guide-close" onClick={() => setModal(null)} aria-label="説明を隠す">×</button></div>
          <p>頼む側か、サービスを提供する側かで選んでください。</p>
          {categoryGuide.map((item) => <p key={item.key}><b>{item.label}</b>　{item.detail}　例：{item.example}</p>)}
          <button type="button" className="help-hide" onClick={() => setModal(null)}>隠す</button>
        </div>}
        {industryFilter !== 'all' && <button className="clear-industry" onClick={() => setIndustryFilter('all')}><IndustryIcon group={getIndustryGroup(industryFilter)?.name ?? 'その他'} />{industryFilter}で絞り込み中 <i>×</i></button>}
        {industryFilter !== 'all' && getIndustryGroup(industryFilter) && <div className="subindustry-filter" aria-label="詳細業種で絞り込む"><button className={industryFilter === getIndustryGroup(industryFilter)?.name ? 'selected' : ''} onClick={() => setIndustryFilter(getIndustryGroup(industryFilter)?.name ?? 'all')}>すべて</button>{getIndustryGroup(industryFilter)?.children.map((industry) => <button key={industry} className={industryFilter === industry ? 'selected' : ''} onClick={() => setIndustryFilter(industry)}>{industry}</button>)}</div>}
        <label className="search-keyword"><span>キーワードで探す</span>
          <input value={requestKeyword} onChange={(event) => setRequestKeyword(event.target.value)}
            maxLength={40} placeholder="タイトル・本文・キーワード・業種・エリア・投稿者" /></label>
        <div className="filters" role="group" aria-label="投稿を絞り込む">{([['all', 'すべて'], ...workIntentKeys.map(key => [key, workIntentOptions[key].label])] as ['all' | WorkIntent, string][]).map(([key,label]) => <button key={key} className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}<span>{count(key)}</span></button>)}</div>
        {/* 絞り込みは畳んでおく。開いたままだと、それだけで画面の半分を占めて
            肝心の投稿が1件も見えない。使う人は「まず並びを見て、合わなければ
            絞る」ので、閉じているほうが順番に合う。使っている条件の数は
            見出しに出すので、閉じていても効いていることは分かる。 */}
        <details className="member-filters">
          <summary>絞り込む{activeFilterCount > 0 && <i>{activeFilterCount}</i>}<span aria-hidden="true">▾</span></summary>
          <div className="member-filters-body">
          <label className="wide"><span>募集状況</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'open' | 'closed' | 'all')}><option value="open">募集中</option><option value="closed">募集終了</option><option value="all">すべて</option></select></label>
          {/* 地方でも都道府県でも切れるようにする。地方だけだと「東京の人を
              探したい」に応えられず、都道府県だけだと47個から選ぶことになる。 */}
          <label><span>エリア</span><select value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}>
            <option value="all">全国</option>
            {regions.map((region) => <optgroup label={region.name} key={region.name}>
              <option value={`region:${region.name}`}>{region.name}すべて</option>
              {region.prefectures.map((prefecture) => <option value={`pref:${prefecture}`} key={prefecture}>{prefecture}</option>)}
            </optgroup>)}
          </select></label>
          <label><span>業種</span><select value={getIndustryGroup(industryFilter)?.name ?? 'all'} onChange={(event) => setIndustryFilter(event.target.value)}><option value="all">すべての業種</option>{industryGroups.map((group) => <option value={group.name} key={group.name}>{group.name}</option>)}</select></label>
          <label className={canFilterByBudget(stats.level) ? '' : 'is-locked'}><span>案件の予算 {!canFilterByBudget(stats.level) && <em>{rankNames[2]}から</em>}</span><select value={budgetFilter} disabled={!canFilterByBudget(stats.level)} onChange={(event) => setBudgetFilter(event.target.value)}><option value="all">すべての予算</option>{Object.entries(budgetBands).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          </div>
        </details>
        <div className="card-list">
          {/* お金をいただいている枠なので、絞り込みに関係なくいちばん上に出す */}
          {listAds.map((ad) => <article className="need-card is-ad" key={ad.id} onClick={() => openListAd(ad)}>
            <div className="card-topline"><span className="kind ad-kind">PR</span><span className="card-top-actions"><span className="deadline">{ad.memberCompany || ad.memberName}</span></span></div>
            <h3>{ad.title}</h3>
            {ad.imageUrl && <img className="need-thumb" src={ad.imageUrl} alt="" loading="lazy" decoding="async" />}
            {ad.description && <p className="need-body">{adDescriptionPreview(ad.description)}</p>}
            {ad.linkUrl && <p className="ad-card-link">{ad.linkUrl.replace(/^https?:\/\//, '')}</p>}
            {/* カードを押すと広告主のページへ飛ぶ（出した人が買ったのはそこ）ので、
                オファーは別のボタンにして、押し間違いで飛ばないよう伝播を止める。 */}
            {!ad.mine && <button className="intro-button" onClick={(event) => { event.stopPropagation(); openAdIntroduction(ad); }}>この広告にオファー <span>→</span></button>}
          </article>)}
          {shown.length === 0 ? <div className="empty"><b>条件に合う投稿がありません</b><span>絞り込みを変えて探してみましょう。</span></div> : shown.map(needCard)}
        </div>
        </>}
      </section> : activeTab === 'recommend' ? <section className="mobile-board recommend-page" {...panelProps('recommend')}>
        <div className="section-title"><div><h2>おすすめ案件</h2></div><span>{recommendedAll.length}件</span></div>
        <p className="recommend-lead">{hasRecommendationFilters
          ? '登録した業種やキーワードに合う、ほかの会員の募集中の案件です。'
          : '業種やキーワードを登録すると、関連する案件がここに表示されます。'}</p>
        <button className="recommend-settings" type="button" aria-haspopup="dialog" onClick={() => setModal('keywordSettings')}>キーワードを登録・変更</button>
        <button className="recommend-settings" type="button" onClick={() => showProfileSettings('notify-industries')}>
          おすすめ業種を設定
        </button>
        <div className="card-list">
          {recommendedAll.length === 0
            ? <div className="empty"><b>{hasRecommendationFilters ? '条件に合う募集中の案件はまだありません' : '業種やキーワードを登録してください'}</b>
              <button type="button" className="recommend-settings" onClick={() => showSearch()}>すべての案件を探す</button></div>
            : recommendedAll.map(needCard)}
        </div>
      </section> : activeTab === 'recommend-members' ? <div className="home-dashboard" {...panelProps('recommend-members')}>
        <MemberRecommendations
          result={memberRecommendations?.key === memberRecommendationKey ? memberRecommendations : null}
          onSettings={() => showProfileSettings('notify-industries')}
          onRetry={() => setMemberRecommendationRetry((version) => version + 1)}
          onOpen={openMember} />
      </div> : activeTab === 'history' ? <section className="mobile-board" {...panelProps('history')}>
        <button type="button" className="page-back" onClick={() => goTab('home')} aria-label="戻る">‹</button>
        <div className="section-title"><div><h2>閲覧履歴</h2></div><span>{viewedRequests.length}件</span></div>
        <div className="card-list">
          {viewedRequests.length ? viewedRequests.map(needCard) : <div className="empty">
            <b>まだ閲覧履歴がありません</b><span>このブラウザで開いた案件が表示されます。</span>
            <button type="button" className="recommend-settings" onClick={() => showSearch()}>案件を探す</button>
          </div>}
        </div>
      </section> : activeTab === 'profile-design' ? <section className="profile-page"><button className="page-back" type="button" aria-label="戻る" onClick={()=>goTab('settings')}>‹</button><ProfileDesignEditor name={shownName} avatar={stats.avatarUrl} company={stats.company} onAvatar={()=>showProfileSettings()} onSaved={()=>{showToast('プロフィールデザインを保存しました。');goTab('settings');void openMember(stats.memberId)}}/></section> : activeTab === 'notifications' ? <section className="profile-page"><button type="button" className="page-back" onClick={()=>goTab('settings')} aria-label="戻る">‹</button><FollowNotifications onSettings={()=>goTab('settings')} onOpen={item=>{if(item.kind==='blog'){openSocial({kind:'detail',id:item.subjectId});return;}window.location.assign(requestLinkPath(item.subjectId))}}/></section> : activeTab === 'feed' ? <SocialFeed view={socialView} onView={setSocialView} memberId={stats.memberId} onAuthor={openMember} onManageRequests={showMyPosts}/> : activeTab === 'messages' ? <section className="profile-page messages-page" aria-labelledby="messages-title">
        <header className="dm-list-heading"><h1 id="messages-title">メッセージ</h1><button type="button" onClick={()=>{setSearchMode('members');showSearch()}} aria-label="新規メッセージ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M14 4H5v15h15v-9M10 12l9-9 3 3-9 9-4 1z" strokeLinejoin="round"/></svg>新規</button></header><div className="dm-search"><SearchIcon/><input aria-label="メッセージを検索" value={messageSearch} onChange={e=>setMessageSearch(e.target.value)} placeholder="名前・会社名・メッセージを検索"/></div><div className="dm-filter"><button type="button" aria-pressed={!messageUnreadOnly} onClick={()=>setMessageUnreadOnly(false)}>すべて</button><button type="button" aria-pressed={messageUnreadOnly} onClick={()=>setMessageUnreadOnly(true)}>未読</button></div>
        {/* 案件へのオファーと広告へのオファーは置き場所が別々だが、会員から
            見ればどちらも「あの人との話」なので、1つの箱にまとめて新しい順に
            並べる。押すとその場で会話が開く（案件の詳細へは飛ばさない）。 */}
        {threadsLoading ? <p className="messages-loading">読み込んでいます…</p>
          : threads.length === 0 ? <div className="received-empty"><span>✉</span><b>やり取りはまだありません</b>
            <p>オファーやリファラルを送ると、相手とおふたりだけのやり取りがここにまとまります。</p>
            <button className="submit-button" onClick={() => showSearch()}>案件を見る</button></div>
          : <>
          <ul className="message-list">{orderMessageThreads(threads, messagePins).filter(t=>(!messageUnreadOnly||t.unread>0)&&[t.partnerName,t.partnerCompany,t.title,t.locked?'':t.lastBody].join(' ').toLocaleLowerCase().includes(messageSearch.trim().toLocaleLowerCase())).map((thread) => <MessageSwipeItem key={thread.key} thread={thread} pinned={messagePins.includes(thread.key)}
            onOpen={() => openThread(thread)} onProfile={() => openMember(thread.partnerId)}
            onPin={() => {
              const next = toggleMessagePin(messagePins, thread.key);
              setMessagePins(next);
              try { localStorage.setItem(messagePinStorageKey(stats.memberId), JSON.stringify(next)); } catch { showToast('会話の固定を保存できませんでした。'); }
            }}
            onHide={() => setHidingThread(thread)}
            onMenu={() => setMessageMenu(thread)} />)}</ul>{!threads.some(t=>(!messageUnreadOnly||t.unread>0)&&[t.partnerName,t.partnerCompany,t.title,t.locked?'':t.lastBody].join(' ').toLocaleLowerCase().includes(messageSearch.trim().toLocaleLowerCase()))&&<p className="messages-loading">該当するメッセージはありません。</p>}</>}
      </section> : activeTab === 'mypage' ? <section className="profile-page" aria-labelledby="profile-page-title">
        <header className="profile-page-heading mypage-heading">
          <div><p>MY PAGE</p><h1 id="profile-page-title">マイページ</h1></div>
          <button className="mypage-settings" onClick={() => goTab('settings')} aria-label="設定">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </button>
        </header>
        {dashboardHref && <a className="mypage-owner-dashboard" href={dashboardHref}>
          <span>管理ダッシュボード</span><span aria-hidden="true">›</span>
        </a>}
        <button className={`rank-card rank-${stats.rank.toLowerCase()} rank-card-slim`} onClick={() => { perksFromProfile.current=false; setPreviewRankLevel(stats.level); setOpenPerk(''); setModal('perks'); }} aria-label={`${stats.rank}会員ランクカード。特典を見る`}>
          <p className="rank-slim-top"><CrownMark /><b>{serviceName}</b></p>
          <RankCrest rank={stats.rank} />
          <h2 className="rank-slim-title">{stats.rank}</h2>
          <p className="rank-slim-sub">MEMBER</p>
          <div className="rank-slim-foot">
            {/* 会員番号は**名前の前**に置く。名簿やお問い合わせで先に聞かれるのが
                こちらなので、カードを見せたときに目が行く順にしておく。 */}
            {stats.memberNo > 0 && <span><small>会員番号</small><b>{memberNoLabel(stats.memberNo)}</b></span>}
            <span><small>会員名</small><b>{shownName}</b></span>
          </div>
          <span className="rank-slim-more">特典を見る ›</span>
        </button>
        <button className="rank-next" onClick={() => { perksFromProfile.current=false; setPreviewRankLevel(stats.level); setOpenPerk(''); setModal('perks'); }}>
          <div className="rank-next-copy"><b>{stats.level >= rankThresholds.length ? '最高ランクに到達' : `あと${invitesToNextRank}人の招待でランクアップ`}</b><span>参加した仲間 {stats.inviteCount}人・オファー {stats.introCount}件</span></div>
          <span className="rank-next-track"><i style={{ width: `${rankProgress}%` }} /></span>
        </button>
        {/* 完成前は利用者向けの入口だけ外した（a43d070）。受付前で未連携のときは
            カード自身が出さない。ログインを開けるか、既に連携がある人だけ戻す。 */}
        <button className="mypage-survey" aria-haspopup="dialog" onClick={() => setModal('keywordSettings')}>
          <span className="mypage-survey-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M5 4h14v16H5zM8 8h8M8 12h5M8 16h7" /></svg>
          </span>
          <span><b>こんな人を探しています</b><small>探す目的を選んで、関連する案件のキーワードを登録できます</small></span>
          <i aria-hidden="true">›</i>
        </button>

        <button className="settings-row" type="button" onClick={()=>void openMember(stats.memberId)}><b>プロフィール・活動ブログを見る</b><i>›</i></button>
        <button className="settings-row nav-ads" type="button" onClick={openAdSettings}><b>広告の掲載・管理</b><i>›</i></button>
        <nav className="mypage-grid" aria-label="マイページのメニュー">
          {mypageTiles.map((tile) => <button key={tile.key} className="mypage-tile" onClick={tile.go}>
            <span className="mypage-tile-icon" aria-hidden="true">{tile.icon}
              {tile.badge > 0 && <i>{tile.badge > 99 ? '99+' : tile.badge}</i>}</span>
            <b>{tile.label}</b>
            <small>{tile.note}</small>
          </button>)}
        </nav>


        {/* お気に入りはマイページの下に置く。ホームの上のほうに出していたが、
            開いた直後に見たいのは新しい案件で、保存したものは**あとから
            見返すもの**なので、探しにくる場所に移した。 */}
        <HomeShelf title="お気に入りした案件" count={favoriteRequests.length} emptyTitle="気になる案件を保存できます" emptyText="カードのハートを押すと、ここにまとまります。" onMore={() => showSearch()}>
          {favoriteRequests.map((need) => <HomeRequestCard key={need.id} need={need} favorite onOpen={() => openNeed(need)} onFavorite={() => toggleFavorite(need)} />)}
        </HomeShelf>

        <LegalLinks />
      </section> : activeTab === 'settings' ? <section className="profile-page" aria-labelledby="settings-title">
        <button type="button" className="page-back" onClick={showOwnProfile} aria-label="戻る">‹</button>
        <h1 id="settings-title" className="page-back-title">設定</h1>
        <section className="settings-section"><h2>会員情報</h2>
          <button type="button" className="settings-row" onClick={showMyPage}><span><b>会員機能・その他</b><small>ステータス・広告管理・招待・お気に入り</small></span><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('profile-design')}><b>プロフィールを編集</b><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('profile')}><b>基本情報を編集</b><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('plan')}><span><b>プラン</b><small>{planName(stats)}</small></span><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('invite')}><b>仲間を招待する</b><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('receipts')}><b>支払い履歴</b><i>›</i></button>
        </section>
        <section className="settings-section"><h2>通知・アプリ</h2>
          <FollowNoticeBell memberId={stats.memberId} onOpen={()=>goTab('notifications')}/>
          <FollowNotifications settings/>
          <button className="settings-row nav-ads" type="button" onClick={openAdSettings}><b>広告の掲載・管理</b><i>›</i></button>
          <a className="settings-row" href="/settings/mail"><span><b>メール配信設定</b><small>お知らせ、メッセージ、案件、オファーのメール</small></span><i>›</i></a>
          <a className="settings-row" href="/settings/line"><span><b>LINE連携</b><small>連携の条件を確認できます。</small></span><i>›</i></a>
          <button type="button" className="settings-row" onClick={() => setModal('keywordSettings')}><b>こんな人を探しています</b><i>›</i></button>
        </section>
        <section className="settings-section"><h2>ヘルプ</h2>
          <button type="button" className="settings-row" onClick={() => setTutorial(true)}><b>使い方をもう一度見る</b><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('feedback')}><b>ご意見</b><i>›</i></button>
          <button type="button" className="settings-row" onClick={() => goTab('blocks')}><b>ブロックした会員を見る</b><i>›</i></button>
          <LegalLinks />
        </section>
        <section className="settings-section"><h2>アカウント</h2>
          <button type="button" className="settings-row" onClick={signOut} disabled={busy}><b>{busy ? 'ログアウト中…' : 'ログアウト'}</b><i>›</i></button>
          <button type="button" className="settings-delete" onClick={() => goTab('delete')}>アカウント削除を依頼する</button>
        </section>
        <LineConnectionCard />
      </section> : activeTab === 'blocks' ? <section className="profile-page"><button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button><BlockedMembersPanel /></section> : activeTab === 'delete' ? <section className="profile-page"><button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button><AccountDeletionPanel /></section> : activeTab === 'offers' ? <section className="profile-page" aria-labelledby="offers-title">
        <button type="button" className="page-back" onClick={showMyPage} aria-label="戻る">‹</button>
        <h1 id="offers-title" className="page-back-title">オファーのやり取り</h1>
        <p className="page-back-lead">届いたオファーと、あなたが出したオファーです。相手とそのままやり取りできます。</p>
        <ReceivedIntroductions onUpgrade={() => goTab('plan')} />
      </section> : activeTab === 'plan' ? <section className="profile-page" aria-labelledby="plan-title">
        <button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button>
        <header className="profile-page-heading"><p>PLAN</p><h1 id="plan-title">プラン</h1><span>今のプランと、切り替え・お支払いの手続きです。</span></header>
        {/* キャンペーン中は、いちばん先に「いま無料であること」と「いつまでか」を
            出す。あとから知ると不意打ちになるので、終わりの日は必ず添える。 */}
        {stats.campaignPlan && <section className="plan-campaign">
          <p className="plan-campaign-tag">{freeCampaign.name}</p>
          <h2>スタンダードが無料</h2>
          <p className="plan-campaign-until">{campaignUntilLabel(stats.campaignUntil)}まで</p>
          <p className="plan-campaign-note">お申し込みもお支払いも要りません。終わる前にご案内します。</p>
        </section>}
        <details className={`plan-card is-${stats.plan}`}>
          <summary>
            <span className="plan-now"><small>プラン</small><b>{planName(stats)}</b></span>
            <span className="plan-usage">今月の投稿 {stats.requestsThisMonth}{stats.requestLimit === UNLIMITED ? '' : ` / ${stats.requestLimit}`}件</span>
            <i aria-hidden="true">▾</i>
          </summary>
          <div className="plan-body">
            {stats.bonusPlan !== 'free' && stats.bonusPeriodEnd
              ? <p className="plan-until">招待特典で{planCatalog[stats.bonusPlan].name}を{stats.bonusPeriodEnd}までご利用いただけます。そのあとは{planCatalog[stats.contractedPlan].name}に戻ります。</p>
              : stats.contractedPlan !== 'free' && stats.planPeriodEnd && <p className="plan-until">{stats.planPeriodEnd} までご利用いただけます</p>}
            {referral?.billing?.yearly && <div className="plan-cycle" role="group" aria-label="お支払いの周期">
              <button className={planCycle === 'month' ? 'active' : ''} onClick={() => setPlanCycle('month')}>月払い</button>
              <button className={planCycle === 'year' ? 'active' : ''} onClick={() => setPlanCycle('year')}>年払い <em>20%OFF</em></button>
            </div>}
            <ul className="plan-list">
              {plans.map((plan) => <li key={plan} className={`plan-${plan}${plan === stats.plan ? ' current' : ''}`}>
                <p className="plan-list-head"><b>{planCatalog[plan].name}</b>{plan === stats.contractedPlan && <em>契約中</em>}{plan !== stats.contractedPlan && plan === stats.bonusPlan && <em className="bonus">招待特典</em>}
                  {/* キャンペーン中は、もとの金額に線を引いて「いまは無料」と出す。
                      金額を消してしまうと、終わったあとの値段が分からないまま
                      使い始めることになり、終了のときに不意打ちになる。 */}
                  <span>{stats.campaignPlan && plan !== 'free'
                    ? <><s>{planPrice(plan, planCycle)}</s><em className="plan-free-now">無料キャンペーン中</em></>
                    : planPrice(plan, planCycle)}</span></p>
                {planCycle === 'year' && plan !== 'free' && !stats.campaignPlan && <p className="plan-list-per-month">{planPerMonthNote(plan)}</p>}
                <p className="plan-list-what"><span>案件の投稿 {planPostLimit(plan)}</span></p>
                {/* 3つに分ける。読み込めなかっただけの人に「準備中です」と
                    言ってしまうと、こちらの設定漏れだと思われるうえ、
                    直し方（開き直す）も伝わらない。 */}
                {/* 運営の特典で開いている人には、購入のボタンを出さない。
                    押しても買うものが無いうえ、特典が効いていないように見える。 */}
                {plan !== 'free' && plan !== stats.contractedPlan && !stats.adminPlan && !stats.campaignPlan && (referral?.billing?.ready
                  ? <button className="plan-pick" onClick={() => startBilling(plan)} disabled={busy}>このプランにする</button>
                  : referralFailed
                    ? <p className="plan-not-ready">お支払いの情報を読み込めませんでした。画面を開き直してもう一度お試しください。</p>
                    : referral
                      ? <p className="plan-not-ready">オンラインでのお申し込みは準備中です。ご希望の方は運営窓口までお知らせください。</p>
                      : <p className="plan-not-ready">読み込んでいます…</p>)}
              </li>)}
            </ul>
            <PlanTable current={stats.plan} />
            {stats.adminPlan && <p className="plan-until">運営のアカウントとして、お支払いなしでスタンダードの機能をお使いいただけます。設定は Cloudflare の ADMIN_EMAILS です。</p>}
            {stats.campaignPlan && !stats.adminPlan && <p className="plan-until">{freeCampaign.name}のため、{campaignUntilLabel(stats.campaignUntil)}まではお申し込みなしでスタンダードをお使いいただけます。{stats.contractedPlan !== 'free' && 'すでにご契約いただいている方は、そのままご契約が続きます（解約はいつでもできます）。'}</p>}
            {referral?.billing?.hasCustomer && !stats.adminPlan && <p className="plan-manage-note">お支払いカードの変更・領収書のダウンロード・解約は、<a href="/support#billing">サポートの「解約・お支払いの変更」</a>からお手続きいただけます。</p>}
            {/* 招待の無料月は止めてある（db/data.ts の REFERRAL_FREE_MONTHS）。
                戻したときにここも一緒に戻るよう、文言は消さずに分岐で残す。 */}
            {referral?.freeMonths
              ? <p className="plan-note">仲間を1人招待してご利用が{referral.qualifyDays}日続くと、{stats.contractedPlan === 'free' ? <><b>自動でスタンダードが1ヶ月使えるようになります</b>（お手続きは要りません）</> : <><b>次回の請求から1ヶ月分自動で引かれます</b></>}。{stats.campaignPlan ? 'いまたまった分は、キャンペーンが終わったあとにそのまま使えます。' : referral.billing?.ready ? '有料プランへのお申し込みは、上のボタンからいつでもどうぞ。解約もいつでもできます。' : ''}</p>
              : !stats.campaignPlan && referral?.billing?.ready
                ? <p className="plan-note">有料プランへのお申し込みは、上のボタンからいつでもどうぞ。解約もいつでもできます。</p>
                : null}
          </div>
        </details>

      </section> : activeTab === 'invite' ? <section className="profile-page" aria-labelledby="invite-title">
        <button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button>
        <header className="profile-page-heading"><p>INVITE</p><h1 id="invite-title">仲間を招待する</h1><span>あなたの招待リンク（または招待コード）から入会した方の人数で<b>ランクが上がります</b>。ランクが上がると、案件に付けられる写真や動画、掲示板の絞り込みが増えます。</span></header>
        {referral && <section className="invite-card" aria-label="仲間を招待する">
          <div className="invite-heading"><p>INVITE</p><h2>仲間を招待する</h2><span>{referral.freeMonths
            ? <>あなたの招待リンクから入会して{referral.qualifyDays}日続いた方1人につき、{stats.contractedPlan !== 'free' ? '会費が1ヶ月無料になります' : 'スタンダードが1ヶ月使えます'}（合計{referral.capTotal}ヶ月まで）。</>
            : <>あなたの招待リンクから入会した方の人数で、あなたのランクが上がります。</>}</span></div>
          <button className="invite-link" onClick={copyInviteLink}><span>{referral.url.replace(/^https?:\/\//, '')}</span><i>{inviteCopied ? 'コピーしました' : 'リンクをコピー'}</i></button>
          {/* コードは招待リンクを識別するためにも表示する。
              登録前のコード入力欄はなくなったので、相手にはリンクを案内する。 */}
          <p className="invite-code"><small>あなたの招待コード</small><b>{referral.code}</b>
            <em>このコードは招待リンクに含まれています。相手には招待リンクを送り、リンクから会員登録してもらってください。</em></p>
          <dl className="invite-stats">
            <div><dt>招待した人</dt><dd>{referral.invitedCount}<small>人</small></dd></div>
            <div><dt>利用中</dt><dd>{referral.activeCount}<small>人</small></dd></div>
            {referral.freeMonths
              ? <div><dt>{stats.contractedPlan !== 'free' ? '無料になった月' : '有料になった月'}</dt><dd>{referral.earnedMonths}<small>ヶ月</small></dd></div>
              : <div><dt>いまのランク</dt><dd>{stats.rank}</dd></div>}
          </dl>
          <ul className="invite-note">
            {referral.waitingCount > 0 && <li><b>{referral.waitingCount}人</b><span>いまご利用を停止しています</span></li>}
            {referral.freeMonths && !!referral.billing?.creditPerReferralYen && <li><b>1人につき {referral.billing.creditPerReferralYen.toLocaleString('ja-JP')}円</b><span>{referral.billing.cycle === 'year' ? '次回の年額のお支払いから引かれます' : '次回の請求から引かれます'}</span></li>}
            {referral.freeMonths && referral.remaining > 0 && referral.qualifyingCount > 0 && <li><b>{referral.qualifyingCount}人</b><span>ご利用が{referral.qualifyDays}日続くと、1ヶ月分の利用料が無料になります</span></li>}
            {referral.freeMonths && referral.waitingCredits > 0 && <li><b>受け取り済み</b><span>合計{referral.capTotal}ヶ月分の上限に達しました。ご紹介はいつでも歓迎ですが、これ以上の無料月は付きません</span></li>}
          </ul>
          <p className="invite-terms">{referral.freeMonths
            ? 'この特典は、予告なく内容の変更または終了をすることがあります。すでに確定した分は、そのままご利用いただけます。'
            : 'ランクの特典は、予告なく内容の変更または終了をすることがあります。'}</p>
        </section>}

        <ReferralBenefits level={stats.level} invitedCount={stats.inviteCount}
          onDetails={() => { perksFromProfile.current=false; setPreviewRankLevel(Math.min(stats.level + 1, rankNames.length)); setOpenPerk(''); setModal('perks'); }} />

      </section> : activeTab === 'receipts' ? <section className="profile-page" aria-labelledby="receipts-title">
        <button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button>
        <header className="profile-page-heading"><p>RECEIPTS</p><h1 id="receipts-title">支払い履歴</h1><span>お支払いのたびに領収書が作られます。ここからいつでも開いて、印刷や保存ができます。</span></header>
        <section className="receipt-card" aria-label="支払い履歴">
          <div className="receipt-heading"><p>RECEIPTS</p><h2>支払い履歴</h2><span>お支払いのたびに領収書が作られます。ここからいつでも開いて、印刷や保存ができます。</span></div>
          {receipts === null ? <p className="receipt-empty">読み込んでいます…</p>
            : !receipts.length ? <p className="receipt-empty">まだお支払いはありません。有料プランや広告のお申し込みをいただくと、ここに並びます。</p>
            : <ul className="receipt-list">{receipts.map((record) => <li key={record.id}>
              <div className="receipt-row">
                <span className="receipt-date">{record.date.replace(/-/g, '/')}</span>
                <b className="receipt-yen">{record.yen.toLocaleString('ja-JP')}円</b>
              </div>
              <small className="receipt-what">{record.what}{!record.paid && <em>お支払い待ち</em>}</small>
              {record.receiptUrl && <a className="receipt-open" href={record.receiptUrl} target="_blank" rel="noopener noreferrer">領収書を開く ›</a>}
            </li>)}</ul>}
        </section>

      </section> : activeTab === 'feedback' ? <section className="profile-page" aria-labelledby="feedback-title">
        <button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button>
        <header className="profile-page-heading"><p>YOUR VOICE</p><h1 id="feedback-title">こうしてほしい、を聞かせてください</h1><span>{serviceName}は作っている途中です。足りないところ、使いにくいところを教えてください。</span></header>
        <section className="feedback-card" aria-label="機能改善のご意見">
          <div className="feedback-heading"><p>YOUR VOICE</p><h2>こうしてほしい、を聞かせてください</h2><span>{serviceName}は作っている途中です。使ってみて足りないところ、使いにくいところを教えてください。いただいたご意見は運営が必ず読みます。</span></div>
          {feedbackSent ? <div className="feedback-done"><b>お送りいただきました</b><span>ありがとうございます。続けてお気づきの点があれば、また送ってください。</span><button onClick={() => setFeedbackSent(false)}>もう1件送る</button></div> : <form className="feedback-form" onSubmit={submitFeedback}>
            <label><span>種類</span><select name="category" defaultValue="feature">{feedbackCategories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
            <label><span>内容</span><textarea name="body" required maxLength={1000} rows={4} placeholder="例：業種ごとの案件をまとめて見たい／集まりの告知も出したい" /></label>
            <button className="submit-button" disabled={busy}>{busy ? '送信しています…' : '送る'}</button>
          </form>}
        </section>


      </section> : activeTab === 'posts' ? <section className="profile-page" aria-labelledby="my-posts-title">
        {/* 自分の投稿。件数が増えるので、マイページの中ではなく1ページ取る。 */}
        <button type="button" className="page-back" onClick={showMyPage} aria-label="戻る">‹</button>
        <h1 id="my-posts-title" className="page-back-title">自分の投稿</h1>
        <p className="page-back-lead">掲示板への投稿と、広告とを切り替えて見られます。</p>
        {drafts.length > 0 && <div className="draft-list">
          <p className="draft-list-head">下書き {drafts.length}件</p>
          {drafts.map((draft) => <div className="draft-card" key={draft.id}>
            <b>{String(draft.payload.title || '（タイトル未入力）')}</b>
            <small>{draft.kind === 'ad' ? '広告の下書き' : '投稿の下書き'}　{draft.updatedAt.slice(0, 10).replace(/-/g, '/')}</small>
            <div className="my-request-actions">
              <button type="button" onClick={() => {
                if (draft.kind === 'ad') {
                  openAdSettings();
                  startAdFlow({ title: String(draft.payload.title ?? ''), description: String(draft.payload.description ?? ''), linkUrl: String(draft.payload.linkUrl ?? '') });
                  setAdDraftId(draft.id);
                  if (typeof draft.payload.placement === 'string') setAdPlacement(draft.payload.placement);
                  if (typeof draft.payload.industry === 'string') setAdIndustry(draft.payload.industry);
                  if (typeof draft.payload.startDate === 'string') setAdStart(draft.payload.startDate);
                  if (typeof draft.payload.endDate === 'string') setAdEnd(draft.payload.endDate);
                  if (typeof draft.payload.days === 'number') setAdDays(draft.payload.days);
                } else {
                  setEditingRequest(null);
                  setRequestDraftId(draft.id);
                  setRequestDraftPayload(draft.payload);
                  const draftIndustries = Array.isArray(draft.payload.industryTags) ? draft.payload.industryTags.filter((item): item is string => typeof item === 'string') : [];
                  setRequestIndustries(draftIndustries);
                  setRequestIndustryGroup(getIndustryGroup(draftIndustries[0] ?? '')?.name ?? 'IT・システム');
                  setRequestKeywords(Array.isArray(draft.payload.keywords) ? draft.payload.keywords.filter((item): item is string => typeof item === 'string') : []);
                  setRequestKeywordDraft('');
                  setRequestKeywordError('');
                  setMeetingDraft(String(draft.payload.title ?? ''));
                  setRequestDetail(true);
                  setModal('request');
                }
              }}>続きを書く</button>
              <button type="button" className="is-danger" onClick={() => { void fetch(`/api/drafts/${encodeURIComponent(draft.id)}`, { method: 'DELETE' }).then(() => setDrafts((current) => current.filter((item) => item.id !== draft.id))); }}>削除する</button>
            </div>
          </div>)}
        </div>}

        {/* 掲示板と広告の切り替え。**どちらも「自分が出したもの」**なので同じ場所にまとめる。
            広告は買う画面（広告タブ）にも出るが、あちらは直近90日ぶんだけ。ここは全部残す。 */}
        <div className="post-kinds" role="tablist" aria-label="投稿の種類">
          {([['request', '掲示板への投稿', myRequests.length], ['ad', '広告', adHistory?.length ?? null]] as const).map(([key, label, count]) =>
            <button key={key} role="tab" aria-selected={postKind === key} className={postKind === key ? 'selected' : ''}
              onClick={() => setPostKind(key)}>{label}{count !== null && <span>{count}</span>}</button>)}
        </div>

        {postKind === 'request' ? <>
        <dl className="post-totals">
          <div><dt>投稿</dt><dd>{myRequests.length}<small>件</small></dd></div>
          <div><dt>募集中</dt><dd>{openPostCount}<small>件</small></dd></div>
          <div><dt>届いたオファー</dt><dd>{postTotals.intro}<small>件</small></dd></div>
          <div><dt>やり取り</dt><dd>{postTotals.comment}<small>件</small></dd></div>
        </dl>

        <div className="post-filters" role="group" aria-label="投稿の絞り込み">
          {([['all', 'すべて', myRequests.length], ['open', '募集中', openPostCount], ['closed', '募集終了', myRequests.length - openPostCount]] as const).map(([key, label, count]) =>
            <button key={key} className={postFilter === key ? 'selected' : ''} onClick={() => setPostFilter(key)} aria-pressed={postFilter === key}>{label} <span>{count}</span></button>)}
        </div>

        {!myRequests.length
          ? <p className="my-requests-empty">まだ投稿がありません。右下の「＋」から、探している人を書いてみてください。</p>
          : !shownPosts.length
          ? <p className="my-requests-empty">この条件に当てはまる投稿はありません。</p>
          : <ul className="my-request-list">{shownPosts.map((item) => {
            return <li key={item.id} className={`my-request${isPostOpen(item) ? '' : ' is-done'}`}>
              <div className="my-request-top">
                <span className="my-request-state">{recruitmentStatusLabel(item, today)}</span>
                <small>{item.createdAt.slice(0, 10).replace(/-/g, '/')} 投稿</small>
                <button type="button" className="my-request-more" aria-label={`${item.title}の操作`} onClick={() => setPostMenu({ kind: 'request', id: item.id })}>⋯</button>
              </div>
              <b className={`kind ${workBadge(item.workIntent).className}`}>{workBadge(item.workIntent).label}</b><b className="my-request-title">{item.title}</b>
              <p className="my-request-meta">
                <span>募集期限 {listingDeadlineLabel(item.deadline)}</span>
                <span>オファー {item.offerCount}件</span>
                <span>リファラル {item.referralCount}件</span>
                {item.imageCount > 0 && <span>写真 {item.imageCount}枚</span>}
                {item.hasVideo && <span>動画あり</span>}
              </p>
            </li>;
          })}</ul>}
        </> : <>
          {/* 広告は消せない。お金をいただいたものなので、記録ごと消してよいものではない。
              掲載中のものは取り下げられる（withdrawingAd）。 */}
          {adHistory === null ? <p className="my-requests-empty">読み込んでいます…</p>
            : !adHistory.length ? <p className="my-requests-empty">まだ広告を出していません。下の「広告」から出せます。</p>
            : <>
              <dl className="post-totals">
                <div><dt>掲載</dt><dd>{adHistory.length}<small>件</small></dd></div>
                <div><dt>掲載中</dt><dd>{adHistory.filter((ad) => adState(ad).tone === 'live').length}<small>件</small></dd></div>
                <div><dt>のべ表示</dt><dd>{adHistory.reduce((sum, ad) => sum + ad.viewCount, 0)}<small>回</small></dd></div>
                <div><dt>クリック</dt><dd>{adHistory.reduce((sum, ad) => sum + ad.clickCount, 0)}<small>回</small></dd></div>
              </dl>
              <ul className="my-request-list">{adHistory.map((ad) => {
                const state = adState(ad);
                return <li key={ad.id} className={`my-request${state.tone === 'live' ? '' : ' is-done'}`}>
                  <div className="my-request-top">
                    <span className={`my-request-state is-${state.tone}`}>{state.label}</span>
                    <small>{formatRange(ad.startDate, ad.endDate)}</small>
                    <button type="button" className="my-request-more" aria-label={`${ad.title || '広告'}の操作`} onClick={() => setPostMenu({ kind: 'ad', id: ad.id })}>⋯</button>
                  </div>
                  <b className="my-request-title">{ad.title || '（内容が未入力）'}</b>
                  <p className="my-request-meta">
                    <span>{placementName(ad.placement)}</span>
                    {!!ad.industry && <span>{ad.industry}</span>}
                    <span>表示 {ad.viewCount}回</span>
                    <span>クリック {ad.clickCount}回</span>
                  </p>
                  {state.editable && <div className="my-ad-actions">
                    <button type="button" onClick={() => openManagedAd(ad.id, 'edit')}>編集する</button>
                    {state.extendable && <button type="button" onClick={() => openManagedAd(ad.id, 'extend')}>掲載期間を延長する</button>}
                  </div>}
                  {state.tone === 'past' && state.editable && <p className="my-ad-ended-note">{endedAdEditNote}</p>}
                </li>;
              })}</ul>
            </>}
        </>}

      </section> : <section className="profile-page" aria-labelledby="profile-settings-title">
        {/* プロフィール設定。入口は右上の顔写真と、設定の「プロフィール」。 */}
        <button type="button" className="page-back" onClick={() => goTab('settings')} aria-label="戻る">‹</button>
        <h1 id="profile-settings-title" className="page-back-title">プロフィール設定</h1>
        {registrationProfilePending && <p>会員登録ができました。会社名や業種を入力して、プロフィールを完成させましょう。</p>}
        <p className="page-back-lead">ここで登録した内容が、案件やオファーのときに相手に見えます。</p>
        <div className="profile-form profile-page-form">
          <label className="photo-upload is-overlay"><input type="file" accept="image/*" onChange={choosePhoto} /><span className="photo-upload-preview">{photoPreview ? <img src={photoPreview} alt="登録する顔写真のプレビュー" /> : stats.avatarUrl ? <img src={stats.avatarUrl} alt="登録する顔写真のプレビュー" /> : null}<b>＋</b></span>{photoChecking ? <small>読み込んでいます…</small> : null}</label>
          <label>お名前 <small className="req">必須</small><input value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={40} placeholder="鈴木 襷" required /></label>
          <label>お名前のふりがな <small>任意</small><input value={profileNameKana} onChange={(event) => setProfileNameKana(event.target.value)} maxLength={60} placeholder="すずき たすき" /></label>
          {/* 会社名は相手に見える札なので必須のまま。ただし**屋号を持たない人が
              いる**。法人名しか受け付けない書き方だと、フリーランスの方はここで
              手が止まってしまうので、名前を広げて、一押しで入る道を横に置く。 */}
          <label>会社名・屋号 <small className="req">必須</small><input value={profileCompany} onChange={(event) => setProfileCompany(event.target.value)} maxLength={80} placeholder="株式会社〇〇／屋号" required /></label>
          <p className="profile-hint">屋号をお持ちでない方は<button type="button" className="profile-hint-fill" onClick={() => setProfileCompany('フリーランス')}>「フリーランス」と入れる</button>。あとからいつでも直せます。</p>
          {/* 会社での役職。**団体の役職を入れる欄ではない**ので、例も会社のものにする。 */}
          <label>役職 <small>任意</small><input value={profilePosition} onChange={(event) => setProfilePosition(event.target.value)} maxLength={60} placeholder="例：代表取締役" /></label>
          <label>会社名のふりがな <small>任意</small><input value={profileCompanyKana} onChange={(event) => setProfileCompanyKana(event.target.value)} maxLength={100} placeholder="かぶしきがいしゃ〇〇" /></label>
          <label>活動エリア <small>任意・検索に使われます</small><select value={profileArea} onChange={(event) => setProfileArea(event.target.value)}><option value="">選択しない</option>{prefectures.map((prefecture) => <option value={prefecture} key={prefecture}>{prefecture}</option>)}</select></label>
          <ProfileIndustryField id="own-industries" label="自分の業種" note="6個まで" selected={profileIndustries} draft={industryDraft.industries} error={industryDraftError.industries}
            onDraft={(value) => { setIndustryDraft((current) => ({ ...current, industries: value })); setIndustryDraftError((current) => ({ ...current, industries: '' })); }}
            onAdd={(value) => addProfileIndustry('industries', 6, value)} onRemove={(value) => setProfileIndustries((current) => current.filter((item) => item !== value))} />
          {registrationProfilePending
            ? <fieldset className="tag-field profile-tag-field registration-keywords-field">
              <legend>おすすめに出したいキーワード <small>任意</small></legend>
              <p>探す目的を選び、関連する案件のキーワードを自由に登録できます。</p>
              <button type="button" className="recommend-settings" aria-haspopup="dialog" disabled={busy}
                onClick={() => setModal('keywordSettings')}>{hasRecommendationKeywords ? 'キーワードを確認・変更する' : 'キーワードを登録する'}</button>
            </fieldset>
            : <ProfileIndustryField id="notify-industries" label="おすすめ業種" note={`${notifyIndustryLimit(stats.level)}個まで。決定キーでも追加できます`} selected={profileNotifyIndustries} draft={industryDraft.notifyIndustries} error={industryDraftError.notifyIndustries} submitOnEnter
            onDraft={(value) => { setIndustryDraft((current) => ({ ...current, notifyIndustries: value })); setIndustryDraftError((current) => ({ ...current, notifyIndustries: '' })); }}
            onAdd={(value) => addProfileIndustry('notifyIndustries', notifyIndustryLimit(stats.level), value)} onRemove={(value) => setProfileNotifyIndustries((current) => current.filter((item) => item !== value))} />}
          <label>会社の年商 <small>任意</small><select value={profileRevenue} onChange={(event) => setProfileRevenue(event.target.value)}><option value="">選択しない</option>{Object.entries(revenueBands).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          {/* 自社のPR。**案件とは別。** 案件は「いま探しているもの」、ここは
              「ふだん何をしている会社か」。プロフィールを開いた人が読む。 */}
          <label className="profile-pr">自社のPR <small>任意・{COMPANY_PR_MAX}文字まで</small>
            <textarea value={profileCompanyPr} onChange={(event) => setProfileCompanyPr(event.target.value)}
              maxLength={COMPANY_PR_MAX} rows={5}
              placeholder="例：都内で店舗の内装工事を20年やっています。飲食店が得意で、図面から施工まで一貫してお引き受けできます。小さな改修でもお気軽にどうぞ。" />
            <em className="profile-pr-count">{profileCompanyPr.length} / {COMPANY_PR_MAX}</em>
          </label>
          <label>Facebook <small>任意・オファーのあとに直接やり取りできます</small><input value={profileFacebook} onChange={(event) => setProfileFacebook(event.target.value)} maxLength={200} placeholder="https://www.facebook.com/your.name" inputMode="url" /></label>
          <button className="profile-save-button" onClick={saveProfile} disabled={busy || !profileName.trim() || !profileCompany.trim()}>{busy ? '保存中…' : 'プロフィールを保存する'}</button>
        </div>
      </section>}
    </main>

      <nav className="bottom-nav is-four" aria-label="アプリメニュー">
        <button className={`nav-home${navHere === 'home' ? ' active' : ''}`} onClick={showHome}><span><HomeIcon /></span><small>ホーム</small></button>
        <button className={`nav-feed${navHere === 'feed' ? ' active' : ''}`} onClick={()=>openSocial({kind:'all'})}><span><FeedNavIcon /></span><small>ブログ</small></button>
        <button className={`nav-messages${navHere === 'messages' ? ' active' : ''}`} onClick={showMessages}
          aria-label={unreadMessages ? `メッセージ 未読${unreadMessages}件` : 'メッセージ'}>
          <span><MessageIcon />{unreadMessages > 0 && <i className="nav-badge">{unreadMessages > 99 ? '99+' : unreadMessages}</i>}</span>
          <small>メッセージ</small>
        </button>
        <button className={`nav-mypage${navHere === 'mypage' ? ' active' : ''}`} onClick={showOwnProfile}><span><PersonIcon /></span><small>プロフィール</small></button>
      </nav>
      {!modal && (isHomeBoardTab(activeTab)||['feed','messages','mypage','search'].includes(activeTab)) && <SocialSpeedDial onAction={socialAction}/>}

      {(modal === 'welcomePost' || modal === 'welcomeConsult') && <Modal
        title={modal === 'welcomePost' ? 'まずは投稿してみよう！' : '仕事の相談をしよう！'}
        lead={modal === 'welcomePost' ? '登録ありがとうございます。探している人や、仕事の困りごとを仲間に伝えてみませんか。' : '「こんな人いませんか？」「誰に頼めばいい？」仕事の相談を、仲間に投稿してみませんか。'}
        onClose={() => setModal(null)}>
        <div className="entry-prompt-actions">
          <p>ひとことで大丈夫です。内容を入力してから投稿できるので、まずは気軽に書いてみましょう。</p>
          <button className="submit-button" onClick={openRequest}>投稿してみる</button>
          <button className="quota-cancel" onClick={() => setModal(null)}>あとで</button>
        </div>
      </Modal>}

      {modal === 'keywordSettings' && <RecommendationSettingsDialog onDismiss={() => setModal(null)}>
        <RecommendationKeywordSettings key={`keywords-${stats.memberId}`} keywords={savedRecommendationKeywords}
          failed={Boolean(keywordState && 'failed' in keywordState)}
          onRetry={() => { setRecommendationKeywordState(null); setRecommendationKeywordAttempt((value) => value + 1); }}
          onSaved={(keywords) => setRecommendationKeywordState({ memberId: stats.memberId, keywords })} />
        <ReferralConsultationDisclosure key={`referral-${stats.memberId}`}>
          <h2>運営に紹介を相談する</h2>
          <p className="survey-privacy"><b>回答は掲示板には公開されません</b>運営だけが確認し、ご紹介に必要な内容だけを候補の方へお伝えします。</p>
          <form className="survey-form" onSubmit={submitSurvey}>
            <label>どんな人・仕事を探していますか？
              <input name="title" required minLength={5} maxLength={120} placeholder="例：店舗のホームページを作れる方を探しています" />
            </label>
            <IndustryPicker legend="探している業種" note="1〜3個" description="大分類を切り替えると、別のジャンルからも選べます。選んだ業種は切り替えても残ります。" selected={surveyIndustries}
              activeGroup={surveyIndustryGroup} onGroupChange={setSurveyIndustryGroup}
              onToggle={(value) => setSurveyIndustries((current) => current.includes(value)
                ? current.filter((item) => item !== value) : current.length < 3 ? [...current, value] : current)} />
            <label>もう少し詳しく <small>任意</small>
              <textarea name="details" maxLength={800} rows={4} placeholder="時期、場所、予算、相談したいことなど" />
            </label>
            <button className="submit-button" disabled={busy || surveyIndustries.length === 0}>
              {busy ? '送っています…' : '運営に相談する'}
            </button>
          </form>
        </ReferralConsultationDisclosure>
        {!!surveys?.length && <section className="survey-history" aria-labelledby="survey-history-title">
          <h2 id="survey-history-title">これまでの回答</h2>
          {surveys.map((survey) => <article className={`survey-card is-${survey.status}`} key={survey.id}>
              <div className="survey-card-head"><div><time>{shortDate(survey.createdAt)}</time><h3>{survey.title}</h3></div>
                <span>{survey.status === 'closed' ? '終了' : survey.introductions.length ? `${survey.introductions.length}人ご紹介` : '運営が探しています'}</span></div>
              <div className="survey-tags">{survey.industryTags.map((tag) => <span key={tag}>{tag}</span>)}</div>
              {survey.details && <p className="survey-details">{survey.details}</p>}
              {!!survey.introductions.length && <div className="survey-introductions">
                <h4>ご紹介した会員</h4>
                {survey.introductions.map((member) => <button key={member.id} className="survey-intro-card" onClick={() => openMember(member.memberId)}>
                  <Avatar src={member.avatarUrl} name={member.displayName} className="member-avatar" />
                  <span><b>{member.displayName}</b><small>{[member.company, ...member.industries].filter(Boolean).join(' · ')}</small><em>{member.note}</em></span>
                  <i aria-hidden="true">›</i>
                </button>)}
                <p>プロフィールから、そのままメッセージを送れます。</p>
              </div>}
              {survey.status !== 'closed' && <button className="survey-close" onClick={() => closeSurvey(survey.id)} disabled={busy}>この相談を終了する</button>}
            </article>)}
        </section>}
      </RecommendationSettingsDialog>}

      {modal === 'request' && !canPostRequest && !editingRequest && <Modal title="今月分の投稿は完了しています" lead={`${planCatalog[stats.plan].name}プランで投稿できる案件は月${stats.requestLimit}件までです。`} onClose={() => setModal(null)}><div className="quota-block"><p>来月になるとまた投稿できます。今すぐ続けて投稿したい場合は、マイページのプラン欄からスタンダードへお切り替えください。何件でも投稿できるようになります。</p>{referral?.freeMonths && <p>仲間を1人招待して{referral.qualifyDays}日続けてご利用いただくと、スタンダードを1ヶ月お試しいただけます。マイページの「仲間を招待する」から招待リンクをお送りください。</p>}<button className="submit-button" onClick={() => { setModal(null); showMyPage(); }}>マイページを開く</button></div></Modal>}

      {modal === 'request' && (canPostRequest || editingRequest) && <Modal title={editingRequest ? '案件を編集' : 'こんな人を探しています'} lead={editingRequest ? '直したいところを書き替えて、保存してください。' : 'ひとことで大丈夫です。「〇〇できる方いませんか」だけでも出せます。'} onClose={closeRequestModal}><form className="form" key={editingRequest?.id ?? `new-${requestDraftId || meetingDraft}`} onSubmit={submitRequest}><fieldset className="request-purpose" style={{ padding: 12, borderRadius: 12, minWidth: 0 }}><legend>投稿の種類</legend>{categoryGuide.map((item) => <label key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', minHeight: 44 }}><input type="radio" name="intent" required value={item.key} defaultChecked={editingRequest ? workIntentFor(editingRequest.workIntent) === item.key : String(requestDraftPayload?.intent ?? '') === item.key} style={{ width: 18, height: 18, minHeight: 18, flex: '0 0 auto', margin: 0 }} /><span><b>{item.formLabel}</b><small style={{display: 'block'}}>{item.summary}</small></span></label>)}</fieldset><label>タイトル<input name="title" required maxLength={90} placeholder="例：採用に強い動画制作会社" defaultValue={editingRequest?.title ?? String(requestDraftPayload?.title ?? meetingDraft).slice(0,90)} /></label><p className="request-policy-note"><b>投稿ルール</b>{requestPostingRule}</p>{/* **ここから下は任意。** 良い投稿の条件ではあるが、投稿がある条件では
          ない。予算も期限もまだ決まっていないから探しているので、決めさせない。
          書きたい人だけが開く（直すときは開いた状態で出す）。 */}
        <button type="button" className={`request-more${requestDetail ? ' is-open' : ''}`} aria-expanded={requestDetail} onClick={() => setRequestDetail((open) => !open)}>
          <b>詳しく書く</b><small>業種・予算・期限・写真　どれも任意です</small><i>{requestDetail ? '閉じる' : '開く'}</i>
        </button>
        <div className="request-detail" hidden={!requestDetail}>
        <label>詳しい内容 <small>任意</small>{descriptionLimit(stats.level) > 600 && <small className="req">上限なし</small>}<textarea name="description" maxLength={descriptionLimit(stats.level)} rows={4} placeholder="どんな課題があり、どんな人をオファーしてほしいか" defaultValue={editingRequest?.description ?? String(requestDraftPayload?.description ?? meetingDraft)} /></label><IndustryPicker legend="関連する業種" note="任意・3個まで。選ぶとその業種の会員にお知らせが届きます" description="大分類を切り替えると、別のジャンルからも選べます。選んだ業種は切り替えても残ります。" selected={requestIndustries} activeGroup={requestIndustryGroup} onGroupChange={setRequestIndustryGroup} onToggle={(industry) => toggleIndustry(industry, requestIndustries, setRequestIndustries, 3)} /><RequestKeywordField selected={requestKeywords} draft={requestKeywordDraft} error={requestKeywordError} onDraft={(value) => { setRequestKeywordDraft(value); setRequestKeywordError(''); }} onAdd={(value) => { const result = addRequestKeywords(requestKeywords, value ?? requestKeywordDraft); setRequestKeywords(result.next); setRequestKeywordError(result.error); if (!result.error) setRequestKeywordDraft(''); }} onRemove={(value) => setRequestKeywords((current) => current.filter((item) => item !== value))} /><label>予算 <small>任意・選ばないと「応相談」</small><select name="budgetBand" defaultValue={editingRequest?.budgetBand ?? String(requestDraftPayload?.budgetBand ?? '')}><option value="">選ばない（応相談）</option>{Object.entries(budgetBands).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>予算のくわしい書き方 <small>任意</small><input name="budgetLabel" maxLength={60} placeholder="例：月額20〜40万円／初回は50万円まで" defaultValue={editingRequest?.budgetLabel ?? String(requestDraftPayload?.budgetLabel ?? '')} /></label><label>希望エリア <small>任意</small><select name="area" defaultValue={editingRequest?.area ?? String(requestDraftPayload?.area ?? '')}><option value="">指定しない</option>{requestAreaOptions.map((area) => <option value={area} key={area}>{area}</option>)}</select></label><label>募集期限 <small>任意・決めないと期限なし。期限を過ぎても投稿は残り、募集終了になります</small><input name="deadline" type="date" min="2026-08-27" defaultValue={editingRequest && !isUnlimitedListingDeadline(editingRequest.deadline) ? editingRequest.deadline : (typeof requestDraftPayload?.deadline === 'string' && !isUnlimitedListingDeadline(requestDraftPayload.deadline) ? requestDraftPayload.deadline : '')} /></label>{editingRequest && <label>募集状況<select name="status" defaultValue={editingRequest.status}><option value="open">募集中</option><option value="closed">募集を終了する</option></select></label>}{/* 写真と動画の枠は、**使えない人にも見せておく**。隠してしまうと
          「そんな機能がある」ことに気づかないので、上のランクへ上がる理由が
          伝わらない。掲示板の絞り込みと同じで、鍵の札を出して押せなくする。 */}
        <div className="request-photos"><p><b>写真を付ける <em>任意</em></b><small>{photoLimit(stats.level) > 1 ? `${stats.rank}は${photoLimit(stats.level)}枚まで付けられます` : '現場や商品の写真があると、一覧で見つけてもらいやすくなります'}<br />
            {/* 一覧のサムネイルは 3:2 の枠。**同じ形なら、切れも余白も出ない。** */}
            横長（3:2）を推奨します。1200×800ピクセルなどが、一覧にそのまま収まります。</small></p><div className="request-photo-grid">{requestPhotoPreviews.map((preview, index) => <span key={preview} className="request-photo-item"><img src={preview} alt={`添付する写真 ${index + 1}枚目`} /><button type="button" onClick={() => removeRequestPhoto(index)} aria-label={`${index + 1}枚目を削除`}>×</button></span>)}{requestPhotos.length < photoLimit(stats.level) && <label className="request-photo-add"><input name="photo" type="file" accept="image/*" multiple={photoLimit(stats.level) > 1} onChange={chooseRequestPhoto} /><b>＋</b><small>{requestPhotos.length ? 'もう1枚' : '写真を選ぶ'}</small></label>}{photoLimit(stats.level) < PHOTO_LIMIT_TOP && Array.from({ length: PHOTO_LIMIT_TOP - photoLimit(stats.level) }, (_, index) => <span className="request-photo-add is-locked" key={`locked-${index}`} aria-hidden="true"><b>＋</b><small>{rankNames[2]}から</small></span>)}</div>{photoLimit(stats.level) < PHOTO_LIMIT_TOP && <p className="request-locked-note"><em>{rankNames[2]}から</em>写真を{PHOTO_LIMIT_TOP}枚まで付けられます。仲間を{Math.max(0, rankThresholds[2] - stats.inviteCount)}人ご招待いただくと {rankNames[2]} です。</p>}</div><div className={canPostVideo(stats.level) ? 'request-video' : 'request-video is-locked'}><p><b>動画を付ける <em>任意</em></b><small>{VIDEO_MAX_SECONDS}秒まで。選ぶと端末の中で自動的に小さくします。</small></p>
        {!canPostVideo(stats.level)
          ? <><span className="request-video-add is-locked" aria-hidden="true"><b>＋</b><small>{rankNames[2]}から</small></span>
            <p className="request-locked-note"><em>{rankNames[2]}から</em>案件に短い動画を付けられます。仲間を{Math.max(0, rankThresholds[2] - stats.inviteCount)}人ご招待いただくと {rankNames[2]} です。</p></>
          : <>
        {videoProgress >= 0
          ? <div className="request-video-busy"><span style={{ width: `${Math.round(videoProgress * 100)}%` }} /><b>動画を小さくしています… {Math.round(videoProgress * 100)}%</b></div>
          : requestVideoPreview
            ? <div className="request-video-item"><video src={requestVideoPreview} controls playsInline preload="metadata" /><button type="button" onClick={removeRequestVideo}>動画を外す</button></div>
            : <label className="request-video-add"><input name="videoPick" type="file" accept="video/*" onChange={chooseRequestVideo} /><b>＋</b><small>動画を選ぶ</small></label>}</>}
      </div>{!editingRequest && adInfo?.ready && <div className="post-as-ad" role="group" aria-label="広告として出すか">
          <p><b>広告としても出しますか</b><small>掲載日数分のお支払いが1回だけかかります。投稿そのものは無料です。</small></p>
          <div className="post-as-ad-picks">
            <button type="button" className={postAsAd ? '' : 'selected'} onClick={() => setPostAsAd(false)}>
              <b>投稿だけ</b><small>無料。関連業種の会員へ通知します</small>
            </button>
            <button type="button" className={postAsAd ? 'selected' : ''} onClick={() => setPostAsAd(true)}>
              <b>広告も出す</b><small>投稿のあと、続けてお申し込みへ</small>
            </button>
          </div>
        </div>}
        </div>
        {/* 出すのに要るのはカテゴリとタイトルだけ。業種を選んでいなくても押せる。 */}
        <button className="submit-button" disabled={busy || videoProgress >= 0}>{busy ? '保存しています…' : editingRequest ? '保存する' : postAsAd ? '投稿して広告の申し込みへ' : '投稿する'}</button>{!editingRequest && <button type="button" className="draft-save" onClick={(event) => { const form = event.currentTarget.form; if (form) void saveRequestDraft(form); }}>下書き保存</button>}</form></Modal>}

      {deletingRequest && <Modal title="この案件を削除しますか" lead="削除すると元に戻せません。" onClose={() => setDeletingRequest(null)}>
        <div className="quota-block">
          <p><b>{deletingRequest.title}</b></p>
          <p>この案件に届いたオファーとリファラル {deletingRequest.introCount}件、それに付いたやり取りも一緒に消えます。写真や動画も消えます。</p>
          <p>募集を止めたいだけなら、削除ではなく<b>編集から「募集を終了する」</b>を選ぶと、記録とやり取りを残したまま新しいオファーを止められます。</p>
          <button className="submit-button is-danger" onClick={confirmDeleteRequest} disabled={busy}>{busy ? '削除しています…' : '削除する'}</button>
          <button className="quota-cancel" onClick={() => setDeletingRequest(null)} disabled={busy}>やめる</button>
        </div>
      </Modal>}

      {/* 掲載の取り下げ。**戻せない。** 空いた枠はすぐ次の人が押さえられるので、そう書く。 */}
      {withdrawingAd && <Modal title="掲載を取り下げますか" lead="取り下げると、その場で出なくなります。" onClose={() => setWithdrawingAd(null)}>
        <div className="quota-block">
          <p><b>{withdrawingAd.title || '（内容が未入力）'}</b></p>
          <p>{placementName(withdrawingAd.placement)}・{formatRange(withdrawingAd.startDate, withdrawingAd.endDate)}</p>
          <p><b>元に戻すことはできません。</b>空いた枠はほかの方がお申し込みになれる状態に戻るため、あとから掲載を再開することはできません。</p>
          <p>残りの日数ぶんの<b>返金と、お使いになった無料券の払い戻しはございません</b>。これまでの表示数・クリック数のレポートは、そのまま残ります。</p>
          <button className="submit-button is-danger" onClick={confirmWithdrawAd} disabled={busy}>{busy ? '取り下げています…' : '取り下げる'}</button>
          <button className="quota-cancel" onClick={() => setWithdrawingAd(null)} disabled={busy}>やめる</button>
        </div>
      </Modal>}

      {deletingAd && <Modal title="この広告を削除しますか" lead="自分の投稿から消します。" onClose={() => setDeletingAd(null)}>
        <div className="quota-block">
          <p><b>{deletingAd.title || '（内容が未入力）'}</b></p>
          <p>掲載中ならその場で止まり、空いた枠はほかの方が申し込めます。元に戻せません。</p>
          <button className="submit-button is-danger" onClick={confirmDeleteAd} disabled={busy}>{busy ? '削除しています…' : '削除する'}</button>
          <button className="quota-cancel" onClick={() => setDeletingAd(null)} disabled={busy}>やめる</button>
        </div>
      </Modal>}

      {postMenu && <Modal title="操作" lead={postMenu.kind === 'ad' ? '編集・確認・削除ができます。' : '編集・コピー・削除ができます。'} onClose={() => setPostMenu(null)}>
        <div className="quota-block">
          {postMenu.kind === 'request' && <>
            <button type="button" className="submit-button" onClick={() => { const item = myRequests.find((entry) => entry.id === postMenu.id); setPostMenu(null); if (item) openEditRequest(item); }}>編集する</button>
            <button type="button" className="submit-button" onClick={() => { const id = postMenu.id; setPostMenu(null); void navigator.clipboard.writeText(requestLinkUrl(id)).then(() => showToast('案件のURLをコピーしました。')).catch(() => showToast('コピーできませんでした。')); }}>URLをコピー</button>
            <button type="button" className="submit-button is-danger" onClick={() => { const item = myRequests.find((entry) => entry.id === postMenu.id); setPostMenu(null); if (item) setDeletingRequest(item); }}>削除する</button>
          </>}
          {postMenu.kind === 'ad' && <>
            {(adHistory ?? []).some((entry) => entry.id === postMenu.id && adState(entry).editable) && (
              <button type="button" className="submit-button" onClick={() => openManagedAd(postMenu.id, 'edit')}>編集する</button>
            )}
            {(adHistory ?? []).some((entry) => entry.id === postMenu.id && adState(entry).extendable) && (
              <button type="button" className="submit-button" onClick={() => openManagedAd(postMenu.id, 'extend')}>掲載期間を延長する</button>
            )}
            <button type="button" className="submit-button" onClick={() => { setPostMenu(null); openAdSettings(); }}>掲載内容を見る</button>
            <button type="button" className="submit-button is-danger" onClick={() => { const ad = (adHistory ?? []).find((entry) => entry.id === postMenu.id); setPostMenu(null); if (ad) setDeletingAd(ad); }}>削除する</button>
          </>}
          <button type="button" className="quota-cancel" onClick={() => setPostMenu(null)}>閉じる</button>
        </div>
      </Modal>}

      {/* オファーには2つある。**人を紹介する**のはギブなので無料のまま、
          **自社で請け負う**のは受注そのものなのでスタンダードから。
          切り替えで入力そのものが変わるのは、自社の場合「あなたとの関係」に
          書きようがないため。 */}
      {modal === 'intro' && (selected || offerAd) && <Modal
        title={offerAd ? 'この広告にオファー' : 'この案件にオファー'}
        lead={offerAd ? `「${offerAd.title}」（${offerAd.memberCompany || offerAd.memberName}さま）へのオファーです。` : `「${selected?.title}」へのオファーです。`}
        onClose={() => { setModal(null); setOfferAd(null); }}>
        <div className="offer-kind" role="group" aria-label="オファーの種類">
          <button type="button" className={offerKind === 'referral' ? 'selected' : ''} onClick={() => setOfferKind('referral')} aria-pressed={offerKind === 'referral'}>
            <b>リファラル<em>無料</em></b><small>知り合いを紹介します。人をつなぐだけなので、どのプランでもどうぞ。</small></button>
          <button type="button" className={offerKind === 'self' ? 'selected' : ''} onClick={() => setOfferKind('self')} aria-pressed={offerKind === 'self'}>
            {/* **「有料」と書いたまま、実は無料で使えていた。** キャンペーン中は
                全員がスタンダードの状態になる（app/effective-plan.ts）ので、
                この欄はもともと開いている。書き方だけが追いついていなかった。 */}
            <b>オファー<em>{planFree ? '無料' : '有料'}</em></b><small>自社で請け負います。{planFree
              ? `${freeCampaign.name}のため、${campaignUntilLabel()}まではどのプランでも無料でお送りいただけます。`
              : '仕事を受ける話なので、スタンダードから。'}</small></button>
        </div>
        {offerKind === 'self' && stats.plan === 'free'
          ? <div className="offer-locked">
            <p><b>オファー（自社で請け負う）は、スタンダードプランからお送りいただけます。</b></p>
            <p>リファラル（知り合いのご紹介）は、無料プランのままいつでもどうぞ。</p>
            <button className="submit-button" onClick={() => { setUpgradeNote(''); setModal('upgrade'); }}>プランを見る</button>
          </div>
          : <form className="form" onSubmit={submitIntroduction} key={offerKind}>
            {offerKind === 'self' ? <>
              <label>ご担当者名<input name="personName" required maxLength={60} defaultValue={stats.displayName} /></label>
              <label>会社・屋号<input name="personCompany" required maxLength={80} defaultValue={stats.company} /></label>
              <label>お請けできること・実績<textarea name="fitReason" required maxLength={400} rows={3} placeholder="例：同じ規模の内装を年10件。着工まで2週間でお請けできます。" /></label>
            </> : <>
              <label>お名前<input name="personName" required maxLength={60} /></label>
              <label>会社・屋号<input name="personCompany" required maxLength={80} /></label>
              <label>あなたとの関係<input name="relationship" required maxLength={120} placeholder="例：取引先、友人" /></label>
              <label>オファーしたい理由<textarea name="fitReason" required maxLength={400} rows={3} /></label>
              <label className="consent"><input type="checkbox" name="consentConfirmed" required /> ご本人にオファーの了承を得ています</label>
            </>}
            <button className="submit-button" disabled={busy}>{busy ? '送っています…' : 'オファーを送る'}</button>
          </form>}
      </Modal>}

      {/* 無料のままオファーが届いた人への案内。数と日付までは受け箱で見えて
          いるので、ここは「開けます」の一言に絞る。 */}
      {modal === 'upgrade' && <Modal title="オファーが届いています" lead={upgradeNote || (lockedIntros ? `あなたの案件に ${lockedIntros}件のオファーが届いています。` : '')} onClose={() => setModal(null)}>
        <div className="upgrade-panel">
          <p>スタンダードプランにすると、<b>オファーを受け取ることができます</b>。</p>
          <ul>
            <li>届いたオファーの中身を読む</li>
            <li>オファーをくれた方とやり取りする</li>
            <li>オファー（自社で請け負う）を送る</li>

          </ul>
          <p className="upgrade-free">リファラル（知り合いのご紹介）は、これまでどおり無料プランのままどうぞ。</p>
          <button className="submit-button" onClick={() => { setModal(null); goTab('plan'); }}>プランを見る</button>
          <button className="quota-cancel" onClick={() => setModal(null)}>あとで</button>
        </div>
      </Modal>}

      {/* ルーレットは**画面いっぱい**にする。盤・結果・ボタンが縦に並ぶので、
          いつもの高さだと結果を見るのにスクロールが要る。 */}
      {SHOW_MEMBER_GACHA && modal === 'gacha' && gacha && gacha.season && <Modal title={gacha.season.name} lead={gacha.season.lead} full onClose={() => setModal(null)}>
        <div className={`gacha is-${gacha.season.theme}`}>
          {/* 舞台。**モーダルの端まで色を伸ばす**（margin:0 -20px）。
              白い紙の上に絵を置いただけだと、催しをやっている感じが出ない。
              後光と紙吹雪は飾りなので、読み上げからは外す。 */}
          <div className={`gacha-stage${gacha.drawnToday && !gachaSpinning && gacha.prize?.days ? ' is-win' : ''}${gachaSpinning ? ' is-skippable' : ''}`}
            onClick={gachaSpinning ? tapGacha : undefined}>
            <span className="gacha-rays" aria-hidden="true" />
            <span className="gacha-confetti" aria-hidden="true">
              {GACHA_CONFETTI.map((piece, index) => <i key={index} style={{ left: piece.left, background: piece.color, animationDelay: piece.delay }} />)}
            </span>
            <p className="gacha-stage-top">
              <span className="gacha-chip">毎日1回・無料</span>
              {/* 運営のアカウントだと**一目で分かるようにする。** これが出て
                  いなければ、そのメールは ADMIN_EMAILS に入っていない。
                  出ていないのに「回せない」と悩むことがないように。 */}
              {gacha.master && <span className="gacha-chip is-master">運営・何度でも</span>}
              {/* 1日目に「1日つづけて」と出すと、続けている感じが出ないどころか
                  数え方が変に見える。2日目から出す。 */}
              {gacha.streak > 1 && <span className="gacha-streak">{gacha.streak}日つづけて</span>}
            </p>
            {/* ルーレットの回。**盤に見えているコマ数が、そのまま当たりやすさ**
                になっている（サーバーが並びを作って渡している）。針と真ん中の
                ボタンは動かさず、盤だけを回す。 */}
            {gacha.season.motion === 'wheel'
              ? <div className={`gacha-wheel${gachaSpinning ? ' is-spinning' : ''}`}>
                <span className="gacha-wheel-pin" aria-hidden="true" />
                <div className="gacha-wheel-turn" ref={gachaWheel}>
                  <svg viewBox="-104 -104 208 208" role="img" aria-label={`${gacha.season.name}の盤`}>
                    {gacha.season.segments.map((key, at) => {
                      const prize = gacha.season?.prizes.find((item) => item.key === key);
                      const rank = !prize?.days ? 'is-miss' : prize.days >= 3 ? 'is-top' : 'is-win';
                      const span = 360 / gacha.season!.segments.length;
                      const mid = (at + 0.5) * span;
                      // 下半分のコマは**文字だけ180度返す。** 返さないと、
                      // 盤の下側の名前が全部さかさまになって読めない。
                      const flip = mid > 90 && mid < 270;
                      const letters = [...(prize?.short ?? '')];
                      return <g key={at} className={rank}>
                        <path d={wheelSlice(at, gacha.season!.segments.length, 100)} />
                        {/* 日本語は**縦に積む**。コマの幅は20分の1しかないので、
                            横に置くと2文字で外にはみ出す。 */}
                        <text transform={`rotate(${mid}) translate(0 -72) rotate(${flip ? 180 : 0})`}>
                          {letters.map((letter, line) =>
                            <tspan key={line} x="0" y={(line - (letters.length - 1) / 2) * 14}>{letter}</tspan>)}
                        </text>
                      </g>;
                    })}
                  </svg>
                </div>
                {/* 押すところは真ん中のひとつ。回っていなければ回し、
                    回っていれば止める。結果が届くまでは押せない。 */}
                <button type="button" className="gacha-wheel-go" onClick={tapGacha}
                  disabled={gachaSpinning ? !gachaCanStop : gacha.drawnToday && !gacha.master}>
                  {/* **その場で何ができるかを、そのまま書く。**
                      - まだ引いていない … START
                      - 引き終わった運営 … もう一度（何度でも回せる）
                      - 引き終わった会員 … また明日（押しても回らない）
                      引き終わっても START のままだと、押せば回ると思わせてしまう。 */}
                  {gachaSpinning ? 'STOP'
                    : !gacha.drawnToday ? 'START'
                      : gacha.master ? 'もう一度' : 'また明日'}
                </button>
              </div>
              /* 動画の回。**1枚目には絵を敷く**ので、読み込みが終わるまで穴が
                 空かない。動画が読めないときは絵に落ちる。動画そのものが動くので、
                 そのときは揺らさない。 */
              : <div className={`gacha-machine${gachaSpinning ? ' is-spinning' : ''}${gacha.season.video && gachaVideoOk ? ' has-video' : ''}`}>
                {gacha.season.video && gachaVideoOk
                  ? <video ref={gachaVideo} src={gacha.season.video} poster={gacha.season.machine}
                    muted playsInline preload="auto" onError={() => setGachaVideoOk(false)} />
                  : gacha.season.machine && gachaMachineOk
                    ? <img src={gacha.season.machine} alt="" onError={() => setGachaMachineOk(false)} />
                    : null}
              </div>}
            {/* 結果は舞台の上に出す。引く前は、何が当たるかの見出しを置く。 */}
            {gacha.drawnToday && !gachaSpinning
              ? <p className={`gacha-result${gacha.prize?.days ? ' is-win' : ''}`}>
                {gacha.prize?.tier && <i>{gacha.prize.tier}</i>}
                <b>{gacha.prize?.label}</b>
              </p>
              : <p className="gacha-stage-note">{!gachaSpinning ? '今日のぶんを回せます'
                : gacha.season.motion === 'wheel' ? 'STOPを押すと止まります' : '押すと飛ばせます'}</p>}
            {/* 引き終わったあと、運営には**真ん中をまた押せる**と書く。
                下の「もう一度回す」は画面の下のほうにあって目に入らない。 */}
            {gacha.drawnToday && gacha.master && !gachaSpinning
              && <p className="gacha-stage-note">真ん中を押すと、もう一度回せます</p>}
          </div>

          {!gacha.drawnToday
            ? <>
              {/* 何が当たるかは先に出す。中身を伏せたまま引かせない。
                  **上から順に良い賞**にして、等級の札を先頭にそろえる。
                  横に並べると3つが対等に見えて、どれが上なのか伝わらない。 */}
              <ul className="gacha-prizes">{gacha.season.prizes.map((prize) => {
                const reward = prize.days ? `無料券 ${prize.days}日分` : '';
                return <li key={prize.key} className={prize.days >= 3 ? 'is-top' : prize.days ? 'is-win' : ''}>
                  {/* 等級の名前が無い回（おみくじ）は、欄を線だけにする。 */}
                  <i>{prize.tier || '—'}</i><b>{prize.label}</b>
                  {/* 中身がそのまま名前になっている回（ふだんの回）では、
                      同じことを2度書かない。おみくじのように名前と中身が
                      違う回だけ、もらえる日数を右に出す。 */}
                  {reward && !prize.label.includes(`${prize.days}日分`) && <span>{reward}</span>}
                </li>;
              })}</ul>
              {/* ルーレットは**盤の真ん中が押すところ**なので、下に同じボタンを
                  置かない。回している最中に赤いSTOPと青いSTOPが並ぶと、
                  どちらを押せばいいのか分からなくなる。 */}
              {gacha.season.motion !== 'wheel'
                && <button className="submit-button gacha-draw" onClick={tapGacha} disabled={gachaSpinning}>
                  {gachaSpinning ? '回しています…' : gacha.season.action}
                </button>}
            </>
            : gachaSpinning ? null
            : <>
              <p className="gacha-lead">{gacha.prize?.note}</p>
              {/* たまっている券は**回数券のかたち**にする。数字だけ書くより、
                  持ちものとして見えたほうが、ためる気になる。 */}
              {/* たまっている券は**1枚の回数券にまとめる。** あと何日で使えるかは
                  券そのものの話なので、券の外に別の帯と別の文で並べない
                  （同じ大きさの文が続くと、どれが結果でどれが説明か分からない）。
                  最短の日数（AD_MIN_DAYS）に届くまで出すのは、そこまでは
                  券だけで出せないため。 */}
              {gacha.giftDays > 0 && <p className="gacha-gift">
                <small>たまっている無料券</small>
                <b>{gacha.giftDays}<em>日分</em></b>
                {gacha.giftDays < AD_MIN_DAYS && <>
                  <span className="gacha-gift-gauge" aria-hidden="true">
                    <i style={{ width: `${Math.round((gacha.giftDays / AD_MIN_DAYS) * 100)}%` }} />
                  </span>
                  <small>あと<b>{AD_MIN_DAYS - gacha.giftDays}日分</b>で、券だけで出せます</small>
                </>}
                {gacha.giftExpiresOn && <small>いちばん早い券は{gachaDateLabel(gacha.giftExpiresOn)}まで</small>}
              </p>}
              {gacha.giftDays >= AD_MIN_DAYS
                && <button className="submit-button gacha-draw" onClick={() => { setModal(null); openAdSettings(); }}>この券で広告を出す</button>}
              {gacha.monthDays >= gacha.memberCapDaysPerMonth && <p className="gacha-note">今月ぶんの上限（{gacha.memberCapDaysPerMonth}日分）に達しました。来月1日にまた増やせます。それまでは結果だけのお楽しみです。</p>}
              {/* 運営だけ、何度でも回せる。2回目以降は記録も券も増えないことを
                  必ず書く。書かないと、配った枠の数字が合わないように見える。 */}
              {gacha.master && <>
                <button className="gacha-again" onClick={tapGacha} disabled={gachaSpinning}>もう一度回す</button>
                <p className="gacha-note">運営のアカウントなので、何度でも回せます。{gacha.practice ? 'いまの結果はお試しで、記録も券も増えていません。' : '2回目からはお試しになり、記録も券も増えません。'}</p>
              </>}
            </>}
        </div>
      </Modal>}

      {/* やり取りを一覧から消す前の確認。**相手のぶんは消えない**ことを
          はっきり書く。ここを書かないと、相手の記録まで消したと思われる。 */}
      {messageMenu && <Modal title={`${messageMenu.partnerName}さんとの会話`} lead="固定するか、一覧から削除できます。" onClose={() => setMessageMenu(null)}>
        <div className="quota-block">
          <button type="button" className="submit-button" onClick={() => {
            const next = toggleMessagePin(messagePins, messageMenu.key);
            setMessagePins(next);
            try { localStorage.setItem(messagePinStorageKey(stats.memberId), JSON.stringify(next)); } catch { showToast('会話の固定を保存できませんでした。'); }
            setMessageMenu(null);
          }}>{messagePins.includes(messageMenu.key) ? '固定を解除' : '固定する'}</button>
          <button type="button" className="submit-button is-danger" onClick={() => { setHidingThread(messageMenu); setMessageMenu(null); }}>一覧から削除…</button>
          <button type="button" className="quota-cancel" onClick={() => setMessageMenu(null)}>キャンセル</button>
        </div>
      </Modal>}

      {!!hidingThread && <div className="chat-confirm" role="dialog" aria-modal="true" aria-label="やり取りを一覧から消す">
        <div className="chat-confirm-box">
          <b>このやり取りを一覧から消しますか？</b>
          <p>消えるのは<b>あなたの一覧からだけ</b>です。{hidingThread.partnerName}さんの画面には残ります。
            相手から新しくメッセージが届くと、また一覧に出ます。</p>
          <q className="chat-confirm-quote">{hidingThread.partnerName}さん{hidingThread.kind === 'dm' ? '' : `／${hidingThread.title}`}</q>
          <div className="chat-confirm-actions">
            <button type="button" onClick={() => setHidingThread(null)} disabled={busy}>やめる</button>
            <button type="button" className="is-danger" onClick={confirmHideThread} disabled={busy}>
              {busy ? '消しています…' : '一覧から消す'}
            </button>
          </div>
        </div>
      </div>}

      {modal === 'perks' && <Modal title="ランクの特典" lead="招待して参加した仲間の人数でランクが上がり、できることが増えます。一度上がったランクは下がりません。" onClose={() => { setModal(perksFromProfile.current ? 'member' : null); perksFromProfile.current=false; setOpenPerk(''); }}>
        <div className="perk-panel">
          <div className="perk-membership" aria-label={`あなたは${stats.rank}会員です`}>
            <span>あなたの現在の会員ランク</span>
            <strong>{stats.rank}<small>会員</small></strong>
            <p>下のランクを選ぶと、それぞれの特典を比較できます。</p>
          </div>
          <ol className="perk-ladder" aria-label="ランクの段階">{rankNames.map((name, index) => {
            const level = index + 1;
            return <li key={name} className={`${level === previewRankLevel ? 'now' : ''}${level < previewRankLevel ? ' done' : ''}`}>
              <button type="button" aria-pressed={level === previewRankLevel} aria-controls="rank-perk-preview" onClick={() => { setPreviewRankLevel(level); setOpenPerk(''); }}>
              <span className={`perk-ladder-dot rank-${name.toLowerCase()}`} aria-hidden="true" />
              <b>{name}</b>
              {/* ランクの物差しは**招待して参加した仲間の人数**。オファーの件数ではない。 */}
              <small>{rankThresholds[index] === 0 ? 'はじめから' : `招待${rankThresholds[index]}人`}</small>
              <span className="perk-member-marker">{level === stats.level ? 'あなたのランク' : ''}</span>
              </button>
            </li>;
          })}</ol>

          <p className="perk-now" id="rank-perk-preview" aria-live="polite">
            <b><small>比較中の特典</small>{rankNames[previewRankLevel - 1]}</b>
            <span>{previewRankLevel === 1 ? 'はじめからのランクです。追加の特典はGOLDから解放されます。' : `招待した仲間が${rankThresholds[previewRankLevel - 1]}人になると解放される特典です。`}</span>
            <span className="perk-current-reminder">あなたは{stats.rank}会員です{previewRankLevel !== stats.level && '（会員ランクは変わりません）'}</span>
          </p>

          <ul className="perk-grid">{rankPerks.map((perk) => {
            const unlocked = previewRankLevel >= perk.minLevel && !perk.soon;
            return <li key={perk.key}>
              <button className={`perk-tile${unlocked ? '' : ' locked'}${openPerk === perk.key ? ' open' : ''} needs-${rankNames[perk.minLevel - 1].toLowerCase()}`} onClick={() => setOpenPerk(openPerk === perk.key ? '' : perk.key)}>
                <span className="perk-badge"><PerkIcon perk={perk.key} /></span>
                <i className={perk.soon ? 'soon' : ''}>{perk.soon ? '近日公開' : unlocked ? '' : rankNames[perk.minLevel - 1]}</i>
                <small>{perk.label}</small>
              </button>
            </li>;
          })}</ul>

          {openPerk && (() => {
            const perk = rankPerks.find((entry) => entry.key === openPerk);
            if (!perk) return null;
            const unlocked = previewRankLevel >= perk.minLevel && !perk.soon;
            return <div className={`perk-detail${unlocked ? '' : ' locked'}`}>
              <p className="perk-detail-head"><b>{perk.label}</b><span>{perk.soon ? '近日公開' : unlocked ? 'このランクで解放' : `${rankNames[perk.minLevel - 1]}で解放`}</span></p>
              <p className="perk-detail-body">{perk.detail}</p>
              {perk.soon && <p className="perk-detail-note">この特典はまだ作っている途中です。できあがったら、いまのランクのままお使いいただけます。</p>}
              {!unlocked && !perk.soon && <p className="perk-detail-note">{rankNames[perk.minLevel - 1]}（招待{rankThresholds[perk.minLevel - 1]}人）で解放される特典です。</p>}
            </div>;
          })()}

          <p className="perk-terms">招待リンク・コードから会員登録した方が対象です。リンクを送るだけでは人数に含まれません。</p>
          <p className="perk-terms">広告の割引は重複せず、到達ランクの割引率だけが適用されます。{adsFree && <>{campaignUntilLabel()}までは広告掲載料が無料のため、割引は無料期間終了後に適用されます。</>}</p>
          <p className="perk-terms">特典の内容は、予告なく変更または終了することがあります。ランクは招待して参加した仲間の人数で決まり、下がることはありません。</p>
        </div>
      </Modal>}

      {/* バナーを押して開く、広告の中身。**オファーの入口は下に置く。**
          上から順に「何の広告か → 出している人 → 行き先 → オファー」。
          見てから決められるようにする。 */}
      {modal === 'adDetail' && adDetail && <Modal title="広告の詳細" lead={`${adDetail.memberCompany || adDetail.memberName}さまの広告です。`} onClose={() => { closeOverlay(); setAdDetail(null); }}>
        <div className="ad-detail">
          {/* 文字入りの広告画像も隠さず読めるよう、詳細では画像と本文を分ける。 */}
          <header className="ad-detail-heading">
            <span className="ad-detail-label">PR · {adDetail.memberCompany || adDetail.memberName}</span>
            {adDetail.imageUrl && <img className="ad-detail-image" src={adDetail.imageUrl} alt={`${adDetail.title}の広告画像`} />}
            <h3>{adDetail.title || 'こんな人を探しています'}</h3>
          </header>
          <dl className="ad-detail-facts">
            <div><dt>出しているのは</dt><dd>
              <button className="ad-detail-who" onClick={() => openMember(adDetail.memberId)}>
                {adDetail.memberCompany || '会社名なし'}<small>{adDetail.memberName}・プロフィールを見る ›</small>
              </button>
            </dd></div>
            <div><dt>掲載期間</dt><dd>{formatRange(adDetail.startDate, adDetail.endDate)}</dd></div>
          </dl>
          {adDetail.description && <p className="ad-detail-body"><AdLinkifiedText text={adDetail.description} /></p>}
          {/* 外部のサイトへ出るのは、押した人が選んだときだけにする。
              **掲示板の中の「プロフィール」とは別物**なので、行き先が
              外であることが分かる書き方にする。 */}
          {!!adDetail.linkUrl && <a className="ad-detail-link" href={adDetail.linkUrl} target="_blank" rel="noopener noreferrer">
            広告主のサイトを開く<small>{adDetail.linkUrl.replace(/^https?:\/\//, '')} ↗</small>
          </a>}
          {adDetail.mine
            ? <p className="ad-detail-mine">ご自身の広告です。届いたオファーは「広告」タブから見られます。</p>
            : <button className="ad-detail-offer" onClick={() => { const ad = adDetail; setAdDetail(null); openAdIntroduction(ad); }}>
                この広告にオファー
              </button>}
        </div>
      </Modal>}

      {modal === 'member' && <Modal title={memberProfile?.displayName ? `${memberProfile.displayName}さん` : '会員のプロフィール'}
        lead="" full
        onClose={() => { closeOverlay(); setMemberProfile(null); }}>
        {memberLoading || !memberProfile ? <p className="member-loading">読み込んでいます…</p> : <div className="member-page member-social-profile" style={{'--profile-accent':themeColor(memberProfile.design?.theme??defaultProfileDesign.theme)} as CSSProperties}><ProfileDesignBackdrop design={memberProfile.design}/><div className="member-social-cover">{memberProfile.design?.coverUrl&&<img src={memberProfile.design.coverUrl} alt="カバー画像"/>}{memberProfile.id===stats.memberId&&<button className="profile-own-settings" type="button" aria-label="設定" onClick={()=>goTab('settings')}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09A1.65 1.65 0 0 0 19.4 15z"/></svg></button>}</div><section className="member-social-card">
          <div className="member-head">
            <Avatar src={memberProfile.avatarUrl} name={memberProfile.displayName} className="member-avatar" />
            <div>
              <b>{memberProfile.displayName}</b>
              <small>{[memberProfile.positionTitle, memberProfile.company].filter(Boolean).join('・') || '会社名なし'}</small>
              {memberProfile.id===stats.memberId&&<span className={`member-rank rank-${memberProfile.level}`}>{memberProfile.rank}</span>}
            </div>
          </div>
          {/* 本人が書いたものをそのまま出す。改行も残す（段落で書く人がいる）。 */}
          {!!memberProfile.companyPr && <p className="member-pr">{memberProfile.companyPr}</p>}
          <div className="member-social-counts"><div><b>{memberProfile.followingCount??0}</b><small>フォロー中</small></div><div><b>{memberProfile.followerCount??0}</b><small>フォロワー</small></div><div><b>{memberProfile.postCount??0}</b><small>投稿</small></div></div>
          <div className="member-social-actions">{memberProfile.id===stats.memberId ? null:<><SocialFollowButton key={`${memberProfile.id}-${memberProfile.following}`} authorId={memberProfile.id} memberId={stats.memberId} initialFollowing={memberProfile.following} onChange={()=>{const id=memberProfile.id;void fetch('/api/members/'+encodeURIComponent(id),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(p=>{if(p)setMemberProfile(current=>current?.id===id?p as MemberProfile:current)}).catch(()=>undefined)}}/><button type="button" className="member-message" onClick={()=>messageMember(memberProfile)}>メッセージ</button></>}</div>
          <details className="member-extra"><summary>事業情報・その他</summary><dl className="member-facts"><div><dt>業種</dt><dd>{memberProfile.industries.join('・')||'未設定'}</dd></div><div><dt>活動エリア</dt><dd>{memberProfile.businessArea||'指定なし'}</dd></div>{memberProfile.id===stats.memberId&&<div><dt>オファー</dt><dd>{memberProfile.introCount}件</dd></div>}</dl>          {memberProfile.id !== stats.memberId && <MemberSafetyActions memberId={memberProfile.id} memberName={memberProfile.displayName} onBlocked={() => { setModal(null); setMemberProfile(null); showToast('ブロックしました。この方の案件とメッセージは表示されません。'); void refreshBoard(); }} />}
          {!!memberProfile.facebookUrl && <FacebookLink url={memberProfile.facebookUrl} name={memberProfile.displayName} />}
          </details></section>{memberProfile.id===stats.memberId&&<button type="button" className="own-profile-status" onClick={()=>{perksFromProfile.current=true;setPreviewRankLevel(stats.level);setOpenPerk('');setModal('perks')}}><span className={`own-profile-status-card rank-${stats.rank.toLowerCase()}`} aria-hidden="true"><span className="status-card-brand"><CrownMark />{serviceName}</span><RankCrest rank={stats.rank} /><strong>{stats.rank}</strong><span className="status-card-member">MEMBER</span></span><div className="own-profile-status-copy"><small>ステータスカード・自分のみ</small><b>{stats.rank}</b><span>レベル {stats.level}　招待 {stats.inviteCount}人</span></div><i>›</i></button>}<section className="member-social-content"><div className="post-kinds" role="group" aria-label="企業プロフィールの表示"><button type="button" className={memberProfileTab==='blog'?'selected':''} aria-pressed={memberProfileTab==='blog'} onClick={()=>setMemberProfileTab('blog')}>ブログ</button><button type="button" className={memberProfileTab==='overview'?'selected':''} aria-pressed={memberProfileTab==='overview'} onClick={()=>setMemberProfileTab('overview')}>仕事の依頼</button></div>
          {memberProfileTab==='blog'?<MemberBlogPanel key={memberProfile.id} authorId={memberProfile.id} onOpen={id=>{setMemberProfile(null);openSocial({kind:'detail',id})}}/>:<section className="member-requests">
            <h3>仕事の依頼<span>{memberProfile.requests.length}件</span></h3>
            {!memberProfile.requests.length
              ? <p className="member-empty">いまは出していません。</p>
              : <ul>{memberProfile.requests.map((item) => {
                  // 掲示板に載っているものと同じ投稿。開いてオファーできる。
                  const full = requests.find((entry) => entry.id === item.id);
                  return <li key={item.id}>
                    <button onClick={() => { if (full) { setModal(null); setMemberProfile(null); openNeed(full); } }} disabled={!full}>
                      <b className={`kind ${workBadge(item.workIntent).className}`}>{workBadge(item.workIntent).label}</b>
                      <span>{item.title}</span>
                      <small>{budgetBandLabel(item.budgetBand) || item.budgetLabel || '予算は応相談'}・{item.area || 'エリア指定なし'}</small>
                    </button>
                  </li>;
                })}</ul>}
          </section>}</section>
        </div>}
      </Modal>}

      {/* キャンペーン中は「お支払いは…」と書いたままにしない。実際に無料で出せるのに
          支払いを前提にした文言が出ていると、出すのをためらわせてしまう
          （オファーの案内で同じ食い違いがあったのと同じ理由）。 */}
      {modal === 'ads' && adInfo && <Modal title={editingAd ? '掲載内容を編集' : extendingAd ? '掲載期間を延長' : '広告を出す'}
        lead={editingAd
          ? 'タイトル・説明文・リンク先・画像・届けたい業種を直せます。掲載が終わった広告は、空き枠があればこの画面から期間を延ばせます。'
          : extendingAd
            ? '空き枠がある日だけ、掲載期間を延ばせます。'
            : adsFree
          ? `${campaignUntilLabel()}まで広告掲載料は完全無料。クレジットカードの登録も、お支払いも不要です。`
          : `ご指定の期間だけ広告を掲載できます。お支払いは日数分の1回のみ（税込）。`}
        onClose={closeAdSettings}>
        <div className="ad-panel">
          {!editingAd && !extendingAd && adsFree && <p className="ad-quote"><b>掲載料 0円</b><small>{campaignUntilLabel()}まで、カード登録・支払い不要</small></p>}
          {/* 申し込みの入口は、開いてすぐ目に入るいちばん上に置く。
              下に置くと、掲載中のカードと掲載レポートを越えないと届かない。
              スクロールに貼りつかせる形も試したが、掲載中の広告に重なって
              読めなくなるので、素直に先頭へ。 */}
          {/* 無料券を持っている人は、お支払いの用意ができていなくても進める。
              券は当たった時点で約束したもので、こちらの設定を理由に使えないのは
              筋が違う（サーバー側も同じ線引き）。 */}
          {!editingAd && !extendingAd && (!adsFree && !adInfo.ready && !adGiftDays
            ? <p className="ad-note">広告の受け付けは準備中です。ご希望の方は運営窓口までお問い合わせください。</p>
            : !nextOpenDay
            ? <p className="ad-note">ただいま{adInfo.daysAhead}日先まで、{placementName(adPlacement)}の{currentPlacement.slots}枠すべてが埋まっています。空きが出ましたらお申し込みいただけます。</p>
            : !adFlow
              ? <button className="ad-entry-open" onClick={() => startAdFlow()}>
                  <span><b>{adsFree ? '無料で広告を申し込む' : '新規のお申し込み'}</b><small>{adsFree ? '4ステップで完了・掲載料0円' : adGiftDays > 0 ? `4ステップで完了します。無料券が${adGiftDays}日分あります` : '4ステップで完了します。掲載日数分のお支払いが1回のみ'}</small></span>
                  <i aria-hidden="true">›</i>
                </button>
              : null)}

          {/* 手持ちの無料券。**枚ごとに、期限つきで出す。**
              合計だけだと「いつまでに使えばよいか」が分からず、気づいたら
              切れている、が起きる。使い切った券も残して、履歴として読めるようにする。 */}
          {SHOW_MEMBER_GACHA && adInfo.gifts.length > 0 && !adFlow && !editingAd && !extendingAd && <section className="gift-wallet">
            <p className="gift-wallet-head">
              <span>無料券<small>ガチャで当たった広告の無料日数</small></span>
              <b>{adGiftDays}<em>日分</em></b>
            </p>
            <ul>{adInfo.gifts.map((gift) => {
              const state = giftState(gift.state);
              // 出す日数は状態で変わる。使い切った券に「0日分」と出しても意味が無い。
              const days = gift.state === 'held' ? gift.heldDays : gift.state === 'used' ? gift.days : gift.daysLeft;
              // 期限は**まだ使える券にだけ**添える。使い切った券に「12月9日まで」と
              // 出しても、もう関係がない。切れた券は、いつ切れたかを言う。
              const when = gift.state === 'used' ? `${gachaDateLabel(gift.createdAt)}に当たりました`
                : gift.state === 'expired' ? `${gachaDateLabel(gift.expiresOn)}で期限切れ`
                : gift.expiresOn ? `${gachaDateLabel(gift.expiresOn)}まで` : '期限なし';
              return <li key={gift.id} className={`is-${state.tone}`}>
                <b>{days}<em>日分</em></b>
                <span>
                  <i>{state.label}</i>
                  <small>{when}</small>
                </span>
              </li>;
            })}</ul>
            <p className="gift-wallet-note">広告のお申し込みで、<b>期限の近い券から</b>使います。掲載日数に足りないぶんは、そのままお支払いいただけます。</p>
          </section>}

          {/* いま持っている枠。ここは見るところで、申し込みは上の入口から。
              90日より前の履歴から編集するときは、その1件だけ先頭に足す。 */}
          {(() => {
            const extra = editingAd && !adInfo.slots.some((item) => item.id === editingAd)
              ? (adHistory ?? []).find((item) => item.id === editingAd)
              : undefined;
            const shownSlots = extra ? [extra, ...adInfo.slots] : adInfo.slots;
            // 編集中は、直している枠だけを出す。ほかの枠が上に並ぶと、どこを直せばよいか分からなくなる。
            const visibleSlots = editingAd ? shownSlots.filter((item) => item.id === editingAd) : shownSlots;
            return visibleSlots.length > 0 && !adFlow && <ul className="ad-slot-list">{visibleSlots.map((ad) => {
            const state = adState(ad);
            return <li key={ad.id} className={`ad-slot is-${state.tone}`}>
              <div className="ad-slot-head"><b>{formatRange(ad.startDate, ad.endDate)}</b><span className={`ad-state is-${state.tone}`}>{state.label}</span></div>
              {editingAd !== ad.id && <AdBanner ad={{ title: ad.title, description: ad.description, imageUrl: ad.imageUrl, by: stats.company || shownName }} />}

              {editingAd === ad.id
                ? <form className="ad-fields" onSubmit={(event) => saveAd(event, ad.id)}>
                    {state.tone === 'past' && <p className="my-ad-ended-note">{endedAdEditNote}</p>}
                    <AdFields offer={adInfo} draft={adDraft} onChange={setAdDraft} onImage={chooseAdImage} imageName={adFileName} keepImage={Boolean(ad.imageUrl)} />
                    <div className="ad-industry-pick">
                      <span>届けたい業種 <small>任意</small></span>
                      <div className="ad-industry-tags">
                        <button type="button" className={adIndustry === '' ? 'selected' : ''} onClick={() => setAdIndustry('')}>指定しない</button>
                        {industryGroups.map((group) => <button type="button" key={group.name} className={adIndustry === group.name ? 'selected' : ''} onClick={() => setAdIndustry(group.name)}>{group.name}</button>)}
                      </div>
                    </div>
                    <AdPreview draft={adDraft} fallbackImage={ad.imageUrl} by={stats.company || shownName} />
                    <div className="ad-step-actions"><button type="button" onClick={() => setEditingAd('')} disabled={busy}>キャンセル</button><button className="submit-button" disabled={busy}>{busy ? '保存しています…' : '変更を保存'}</button></div>
                    {state.tone === 'past' && <div className="ad-extend">
                      <p className="ad-step-head"><b>掲載期間の延長（再掲載）</b><span>空き枠がある日だけ、本日から掲載を再開できます。内容の保存とは別に操作します。</span></p>
                      {!extendPreview ? <p className="ad-note">延長できる日数を確認しています…</p>
                        : !extendPreview.canExtend ? <p className="ad-note">{extendPreview.reason || '現在空き枠がないため延長できません。'}</p>
                        : <>
                            <p className="ad-extend-max">あと<b>{extendPreview.extraDaysMax}日</b>まで延長できます。</p>
                            <label className="ad-extend-days"><span>延長する日数</span>
                              <input type="number" min={1} max={extendPreview.extraDaysMax} value={extendDays} onChange={(event) => setExtendDays(Math.max(1, Math.min(extendPreview.extraDaysMax, Number(event.target.value) || 1)))} /></label>
                            <p className="ad-range-note">延長後の掲載期間　{formatRange(extendRangeStart(ad, extendPreview), extendNewEndDate(ad, extendDays, extendPreview))}（終了日 {formatDay(extendNewEndDate(ad, extendDays, extendPreview))}）</p>
                            <p className="ad-quote">
                              {adsFree && <s>{adTotalPrice(ad.placement, extendDays)}</s>}
                              <b>{adsFree ? '0円' : adTotalPrice(ad.placement, extendDays, adInfo.discountRate)}</b>
                              <small>{adsFree
                                ? `${freeCampaign.name}のため、${campaignUntilLabel()}までは延長も無料です`
                                : <>{adDailyPrice(ad.placement)} × {extendDays}日（税込・1回のみ）{adInfo.discountRate > 0 && `／${adInfo.rank}の${Math.round(adInfo.discountRate * 100)}%OFF適用`}</>}</small>
                            </p>
                            <div className="ad-step-actions">
                              <button type="button" className="submit-button" disabled={busy} onClick={() => void saveAdExtend(ad.id)}>{busy ? '処理しています…' : adsFree ? '無料で延長する' : '延長してお支払いへ進む'}</button>
                            </div>
                          </>}
                    </div>}
                  </form>
                : extendingAd === ad.id
                ? <div className="ad-extend">
                    <p className="ad-step-head"><b>掲載期間を延長する</b><span>{state.tone === 'past' ? '掲載は終わっています。本日から空き枠がある日だけ、再掲載できます。' : `いまの掲載終了日は${formatDay(ad.endDate)}です。空き枠がある日だけ延長できます。`}</span></p>
                    {!extendPreview ? <p className="ad-note">延長できる日数を確認しています…</p>
                      : !extendPreview.canExtend ? <p className="ad-note">{extendPreview.reason || '現在空き枠がないため延長できません。'}</p>
                      : <>
                          <p className="ad-extend-max">あと<b>{extendPreview.extraDaysMax}日</b>まで延長できます。</p>
                          <label className="ad-extend-days"><span>延長する日数</span>
                            <input type="number" min={1} max={extendPreview.extraDaysMax} value={extendDays} onChange={(event) => setExtendDays(Math.max(1, Math.min(extendPreview.extraDaysMax, Number(event.target.value) || 1)))} /></label>
                          <p className="ad-range-note">延長後の掲載期間　{formatRange(extendRangeStart(ad, extendPreview), extendNewEndDate(ad, extendDays, extendPreview))}（終了日 {formatDay(extendNewEndDate(ad, extendDays, extendPreview))}）</p>
                          <p className="ad-quote">
                            {adsFree && <s>{adTotalPrice(ad.placement, extendDays)}</s>}
                            <b>{adsFree ? '0円' : adTotalPrice(ad.placement, extendDays, adInfo.discountRate)}</b>
                            <small>{adsFree
                              ? `${freeCampaign.name}のため、${campaignUntilLabel()}までは延長も無料です`
                              : <>{adDailyPrice(ad.placement)} × {extendDays}日（税込・1回のみ）{adInfo.discountRate > 0 && `／${adInfo.rank}の${Math.round(adInfo.discountRate * 100)}%OFF適用`}</>}</small>
                          </p>
                        </>}
                    <div className="ad-step-actions">
                      <button type="button" onClick={() => { setExtendingAd(''); setExtendPreview(null); }} disabled={busy}>キャンセル</button>
                      {extendPreview?.canExtend && <button type="button" className="submit-button" disabled={busy} onClick={() => void saveAdExtend(ad.id)}>{busy ? '処理しています…' : adsFree ? '無料で延長する' : '延長してお支払いへ進む'}</button>}
                    </div>
                  </div>
                : <>
                    <div className="ad-slot-foot"><b>{ad.linkUrl ? ad.linkUrl.replace(/^https?:\/\//, '') : 'リンク先なし'}</b>
                      {state.editable && <button onClick={() => startEditingAd(ad)}>編集する</button>}
                      {state.extendable && <button onClick={() => void startExtendingAd(ad)}>掲載期間を延長する</button>}
                      {/* 取り下げられるのは、いま出ているものだけ。
                          掲載前のものは「変更」で直せるし、終わったものは止めようがない。 */}
                      {state.tone === 'live' && <button className="is-danger" onClick={() => setWithdrawingAd(ad)}>掲載を取り下げる</button>}</div>
                    {state.tone === 'past' && state.editable && <p className="my-ad-ended-note">{endedAdEditNote}</p>}
                    {(ad.viewCount > 0 || state.tone !== 'soon') && <button className="ad-stats-open" onClick={() => toggleStats(ad.id)}>{openStats === ad.id ? 'レポートを閉じる' : '掲載レポートを見る'}<i aria-hidden="true">{openStats === ad.id ? '▴' : '▾'}</i></button>}
                    {openStats === ad.id && (adStats ? <AdAnalytics slot={adStats.slot} days={adStats.days} /> : <p className="ad-analytics-empty">読み込んでいます…</p>)}
                  </>}
            </li>;
          })}</ul>;
          })()}

          {(adsFree || adInfo.ready || adGiftDays > 0) && nextOpenDay && adFlow && <form className="ad-flow" onSubmit={buyAdSlot}>
                  <ol className="ad-steps" aria-label="出すまでの手順">
                    {['掲載枠', '掲載内容', '掲載期間', 'ご確認'].map((name, index) => <li key={name} className={`${index === adStep ? 'now' : ''}${index < adStep ? ' done' : ''}`.trim()}>
                      <b>{index < adStep ? '✓' : index + 1}</b><span>{name}</span>
                    </li>)}
                  </ol>

                  {adStep === 0 && <div className="ad-step">
                    <p className="ad-step-head"><b>掲載枠</b><span>どこに出すかをお選びください。場所によって枠数と見え方が変わります。</span></p>
                    <div className="ad-placements">{adInfo.placements.map((item) => {
                      // 残りは日によって違う。**いちばん早く空いている日**の残りを出す。
                      // その日がまず選ばれるので、出稿する人がいちばん知りたい数になる。
                      const calendar = adInfo.calendars[item.key] ?? [];
                      const firstOpen = calendar.find((day) => day.remaining > 0);
                      const fromToday = Boolean(firstOpen && calendar[0] && firstOpen.date === calendar[0].date);
                      return <button type="button" key={item.key}
                        className={`ad-placement${adPlacement === item.key ? ' is-picked' : ''}`}
                        aria-pressed={adPlacement === item.key}
                        onClick={() => { setAdPlacement(item.key); setAdStart(''); setAdEnd(''); }}>
                        <PlacementDemo placement={item.key} />
                        <span className="ad-placement-copy">
                          <b>{item.name}</b>
                          <small>{item.where}</small>
                          <small>{item.detail}</small>
                          {/* どちらを選べばよいか。**枠の違いより先に、自分が当てはまるか**で決められる。 */}
                          <span className="ad-placement-fit"><em>こんな人におすすめ</em>{item.fit}</span>
                          <span className={`ad-remain${firstOpen ? '' : ' is-full'}`}>{!firstOpen ? <b>ただいま満枠です</b>
                            : <><b>{adSlotRemainLabel(firstOpen.remaining, item.slots)}</b>
                              <span className="ad-remain-meter" aria-hidden="true"><i style={{ width: `${Math.round((firstOpen.remaining / item.slots) * 100)}%` }} /></span>
                              <small>{fromToday ? '今日から出せます' : `${formatDay(firstOpen.date)}から出せます`}</small></>}</span>
                        </span>
                      </button>;
                    })}</div>
                    <div className="ad-step-actions"><button type="button" onClick={closeAdFlow}>キャンセル</button><button type="button" className="submit-button" onClick={() => setAdStep(1)}>次へ：掲載内容</button></div>
                  </div>}

                  {adStep === 1 && <div className="ad-step">
                    <p className="ad-step-head"><b>掲載内容</b><span>タイトルのみでも掲載できます。画像を添えると目に留まりやすくなります。</span></p>
                    <div className="ad-fields"><AdFields offer={adInfo} draft={adDraft} onChange={setAdDraft} onImage={chooseAdImage} imageName={adFileName} /></div>
                    <AdPreview draft={adDraft} by={stats.company || shownName} />
                    {/* **届け先は、中身を書いたあとに選ぶ。** 枠を選ぶ画面に置いていたが、
                        まだ何を出すか決まっていない時点で「どの業種へ」は決めようがない。
                        できあがりを見てからのほうが選べる。
                        どちらの枠でも選べるが、**効き方が違う**ので言い方も変える。
                        掲示板の上位は「その方にだけ出す」、バナーは「その方に先に出す」。
                        当たる相手は、その会員が登録している業種で決まる。 */}
                    <div className="ad-industry-pick">
                      <span>届けたい業種 <small>任意</small></span>
                      <div className="ad-industry-tags">
                        <button type="button" className={adIndustry === '' ? 'selected' : ''} onClick={() => setAdIndustry('')}>指定しない</button>
                        {industryGroups.map((group) => <button type="button" key={group.name} className={adIndustry === group.name ? 'selected' : ''} onClick={() => setAdIndustry(group.name)}>{group.name}</button>)}
                      </div>
                      <small>選んだ業種の方に先に出します。対象の方がいなければ、ほかの方にも出します。</small>
                    </div>
                    <div className="ad-step-actions"><button type="button" onClick={() => setAdStep(0)}>戻る</button><button type="button" className="submit-button" disabled={!adDraft.title.trim()} onClick={() => setAdStep(2)}>{adDraft.title.trim() ? '次へ：掲載期間の指定' : 'タイトルをご入力ください'}</button></div>
                  </div>}

                  {adStep === 2 && <div className="ad-step">
                    <p className="ad-step-head"><b>掲載期間</b><span>カレンダーで開始日と終了日を選ぶと、その期間に絞れます。{placementName(adPlacement)}は同一期間に{currentPlacement.slots}枠までです。</span></p>
                    <AdCalendar days={adCalendarDays} startDate={adStart} endDate={adEnd || (adStart ? shiftDate(adStart, adDays - 1) : '')} onPick={(date) => {
                      if (!adStart || (adStart && adEnd && adStart !== adEnd && date)) {
                        setAdStart(date); setAdEnd(''); setAdDays(AD_MIN_DAYS); return;
                      }
                      const start = date < adStart ? date : adStart;
                      const end = date < adStart ? adStart : date;
                      const span = inclusiveDays(start, end);
                      if (span < AD_MIN_DAYS) { setAdStart(date); setAdEnd(''); return; }
                      if (span > (adInfo.maxDays ?? 30)) return;
                      setAdStart(start); setAdEnd(end); setAdDays(span);
                    }} />
                    <p className="ad-range-note">{!adStart ? '開始日を選んでください' : !adEnd ? '続けて終了日を選んでください' : `${formatRange(adStart, adEnd)}（${adDays}日）`}</p>
                    {/* 動かした結果がいくらになるのか、その場で見えるようにする */}
                    <p className="ad-quote">
                      {/* **ふだんの値段は消さずに残す。** 取り消し線で並べておくと、
                          いくらのものが無料になっているのかが伝わる。 */}
                      {(adsFree || adInfo.discountRate > 0 || adGiftUse > 0) && <s>{adTotalPrice(adPlacement, adDays)}</s>}
                      <b>{adsFree || adFreeByGift ? '0円' : adTotalPrice(adPlacement, adChargeDays, adInfo.discountRate)}</b>
                      <small>{adsFree
                        ? `${freeCampaign.name}のため、${campaignUntilLabel()}までは掲載料が無料です`
                        : adFreeByGift
                        ? `無料券 ${adGiftUse}日分で、この${adDays}日間はお支払いが要りません`
                        : <>{adDailyPrice(adPlacement)} × {adChargeDays}日（税込・1回のみ）
                          {adGiftUse > 0 && `／無料券 ${adGiftUse}日分を差し引き`}
                          {adInfo.discountRate > 0 && `／${adInfo.rank}の${Math.round(adInfo.discountRate * 100)}%OFF適用`}</>}</small>
                    </p>
                    {/* 券を持っている人には、**使うかどうかをその場で選ばせる。**
                        黙って減らすと、まるごと無料にできる日まで取っておきたい人の
                        券が消える。既定は使う（当てたものは使えたほうが嬉しい）。 */}
                    {/* キャンペーン中はそもそも無料なので、券の選択は出さない。
                        出すと「使う」を選べてしまい、無料なのに券が減ったように
                        見える。かわりに、取ってあることだけを伝える。 */}
                    {adsFree && adGiftDays > 0 && <p className="ad-gift-kept">
                      無料券は<b>{adGiftDays}日分</b>お預かりしたままです。{campaignUntilLabel()}を過ぎてからお使いいただけます。
                    </p>}
                    {!adsFree && adGiftDays > 0 && <label className="ad-gift-use">
                      <input type="checkbox" checked={adUseGift} onChange={(event) => setAdUseGift(event.target.checked)} />
                      <span>
                        <b>無料券を使う</b>
                        <small>{adUseGift
                          ? <>この申し込みで<b>{adGiftUse}日分</b>を使います{adGiftDays > adGiftUse && `（残り${adGiftDays - adGiftUse}日分）`}</>
                          : <>手持ちは{adGiftDays}日分。使わずに取っておきます</>}</small>
                      </span>
                    </label>}
                    <p className={`ad-period${adStart && !periodOpen ? ' is-full' : ''}`}>{!adStart
                      ? 'カレンダーから掲載開始日をお選びください'
                      : periodOpen
                        ? `掲載期間　${formatRange(adStart, adEnd || shiftDate(adStart, adDays - 1))}`
                        : 'ご指定の期間に満枠の日が含まれています。掲載日数を短くするか、開始日を変更してください'}</p>
                    <div className="ad-step-actions"><button type="button" onClick={() => setAdStep(1)}>戻る</button><button type="button" className="submit-button" disabled={!adStart || !periodOpen} onClick={() => setAdStep(3)}>次へ：内容のご確認</button></div>
                  </div>}

                  {adStep === 3 && <div className="ad-step">
                    <p className="ad-step-head"><b>お申し込み内容</b><span>{adsFree || adFreeByGift ? 'お支払いは不要です。指定した期間に掲載されます。' : 'お支払い完了後、指定した期間に掲載されます。'}</span></p>
                    <AdBanner ad={{ title: adDraft.title, description: adDraft.description, imageUrl: adDraft.imagePreview, by: stats.company || shownName }} />
                    <dl className="ad-check">
                      <div><dt>掲載枠</dt><dd>{placementName(adPlacement)}<small>{currentPlacement.slots}枠のうち1枠{adPlacement === 'list'
                        ? `／${adIndustry ? `${adIndustry}の方に先に` : 'すべての業種の方に'}`
                        : `／会員全員に${adIndustry ? `（${adIndustry}の方に先に）` : ''}`}</small></dd></div><div><dt>掲載期間</dt><dd>{adStart && formatRange(adStart, adEnd || shiftDate(adStart, adDays - 1))}<small>{adDays}日間</small></dd></div>
                      <div><dt>リンク先</dt><dd>{adDraft.linkUrl ? adDraft.linkUrl.replace(/^https?:\/\//, '') : <em>設定なし</em>}</dd></div>
                      {adGiftUse > 0 && <div><dt>無料券</dt><dd>{adGiftUse}日分を使用<small>{adFreeByGift ? '掲載期間ぶんをすべて無料券でまかないます' : `残り${adChargeDays}日分をお支払いいただきます`}</small></dd></div>}
                      <div className="ad-check-pay"><dt>お支払い額</dt><dd>{adsFree || adFreeByGift ? '0円' : adTotalPrice(adPlacement, adChargeDays, adInfo.discountRate)}<small>{adsFree ? `${freeCampaign.name}のため無料（${campaignUntilLabel()}まで）` : adFreeByGift ? `無料券 ${adGiftUse}日分を使います` : <>{adDailyPrice(adPlacement)}×{adChargeDays}日{adInfo.discountRate > 0 && `・${adInfo.rank}の${Math.round(adInfo.discountRate * 100)}%OFF`}・税込・1回のみ</>}</small></dd></div>
                    </dl>
                    <div className="ad-step-actions"><button type="button" onClick={() => setAdStep(2)}>戻る</button><button type="button" onClick={() => void saveAdDraft()}>下書き保存</button><button className="submit-button" disabled={busy || !adStart || !periodOpen}>{busy ? '処理しています…' : (adsFree || adFreeByGift) ? '無料で申し込む' : 'お支払いへ進む'}</button></div>
                    <p className="ad-note">{adsFree || adFreeByGift
                      ? 'お支払いはありません。指定した期間に掲載されます。掲載内容は掲載開始後も変更いただけます。'
                      : 'お支払いは決済代行会社（Stripe）の画面で行います。掲載内容は掲載開始後も変更いただけます。'}</p>
                  </div>}
                </form>}
        </div>
      </Modal>}


      {modal === 'responses' && <Modal title="オファーのやり取り" lead="届いたオファーと、あなたが出したオファーです。相手とそのままやり取りできます。" onClose={() => setModal(null)}><ReceivedIntroductions onUpgrade={() => { setModal(null); goTab('plan'); }} /></Modal>}

      {modal === 'detail' && selected && <Modal title="案件の詳細" lead={`${selected.authorName}さんの案件です。`} iconOnly onClose={() => closeOverlay()} action={<button className={favoriteIds.includes(selected.id) ? 'detail-heart-header active' : 'detail-heart-header'} onClick={() => toggleFavorite(selected)}>{favoriteIds.includes(selected.id) ? '♥ 保存済み' : '♡ お気に入り'}</button>}><article className="need-detail">
        <div className="card-topline"><span className={`kind ${workBadge(selected.workIntent).className}`}>{workBadge(selected.workIntent).label}</span>{selected.sample && <span className="kind is-sample">サンプル</span>}</div>
        <h3>{selected.title}</h3>
        {!selected.sample && isOpenRequest(selected) && <RequestLinkCopy key={selected.id} url={requestLinkUrl(selected.id)} />}
        {selected.imageUrls.length > 0 && <div className={selected.imageUrls.length > 1 ? 'need-gallery' : undefined}>
          {selected.imageUrls.map((url, index) => <button type="button" key={url} className="need-photo-open" onClick={() => setDetailPhoto(url)} aria-label={`${selected.title}に添えられた写真 ${index + 1}枚目を拡大`}>
            <img className="need-photo" src={url} alt="" loading="lazy" decoding="async" />
            <span>タップで拡大</span>
          </button>)}
        </div>}
        <p><LinkifiedText text={selected.description} /></p>
        {selected.videoUrl && <video className="need-video" src={selected.videoUrl} controls playsInline preload="metadata" />}
        <div className="industry-tags">{selected.industryTags.map((industry) => <span key={industry}>{industry}</span>)}{(selected.keywords ?? []).map((keyword) => <span key={`kw-${keyword}`}>{keyword}</span>)}</div>
        <ActivityCounts need={selected} size="detail" />
        <dl><div><dt>予算</dt><dd>{budgetText(selected)}</dd></div><div><dt>希望エリア</dt><dd>{selected.area || '指定なし'}</dd></div><div><dt>募集期限</dt><dd>{listingDeadlineLabel(selected.deadline)}</dd></div><div><dt>状態</dt><dd>{recruitmentStatusLabel(selected)}</dd></div></dl>
        <div className="detail-author"><Avatar src={selected.authorAvatarUrl} name={selected.authorName} className="member-avatar" /><p><b>{selected.authorName}</b><span>{selected.authorPositionTitle && `${selected.authorPositionTitle}｜`}{selected.authorCompany || '会社名未設定'}</span>{!!selected.authorBusinessArea && <small>{selected.authorBusinessArea}</small>}</p><FacebookLink url={selected.authorFacebookUrl} name={selected.authorName} /></div>
        {selected.mine
          ? <div className="owner-tools">
              <p className="owner-tools-head"><b>あなたの案件</b><span>{stats.rank}の特典が使えます</span></p>
              <div className="owner-tools-row">
                <button onClick={() => { const item = myRequests.find((entry) => entry.id === selected.id); setModal(null); if (item) openEditRequest(item); }}>編集する</button>
                <button disabled={busy || !canExtend(selected)} onClick={() => extendOwnRequest(selected)}>{selected.extendedAt ? '延長ずみ' : `期限を${EXTEND_DAYS}日のばす`}</button>
                <button onClick={() => { setSelected(null); openAdSettings(); }}>広告で上位に出す</button>
                <button className="is-danger" onClick={() => { const item = myRequests.find((entry) => entry.id === selected.id); if (item) setDeletingRequest(item); }}>削除する</button>
              </div>
              <p className="owner-tools-note">{ownerToolsNote(selected)}</p>
            </div>
          : selected.sample
            ? <p className="sample-note">これは掲示板の見本です。実在の会員の投稿ではないので、オファーは送れません。
                本物の投稿には、ここに「この人にオファーする」が出ます。</p>
            : <><button className="submit-button" onClick={() => openIntroduction(selected)}>この人にオファーする</button><button className="detail-report-button" onClick={() => { setReportSent(false); setModal('report'); }}>この案件に異議申し立て</button></>}
        {(selected.myIntroCount > 0 || (selected.mine && selected.introCount > 0)) && <div className="intro-notice">
          <span aria-hidden="true">✓</span>
          {selected.mine
            ? <p><b>オファーが{selected.introCount}件届いています</b><small>オファーの中身は「届いたオファー」で読めます</small></p>
            : <p><b>あなたはこの案件にオファーを{selected.myIntroCount}件送りました</b><small>中身は投稿者だけが読めます。ここには出ません</small></p>}
          {selected.mine && <button type="button" onClick={() => { setSelected(null); setModal('responses'); }}>届いたオファーを見る</button>}
        </div>}
      </article></Modal>}
      {modal === 'report' && selected && <Modal title="この案件への異議申し立て" lead="内容を運営が確認します。申し立てたことや、申し立てた方のお名前は投稿者には表示されません。" onClose={() => setModal('detail')}>
        {reportSent ? <div className="report-success"><b>運営へ送信しました</b><p>内容を確認し、必要に応じて掲載停止などの対応を行います。</p><button onClick={() => setModal('detail')}>案件へ戻る</button></div>
          : <form className="form report-form" onSubmit={submitRequestReport}>
            <p className="report-target">対象案件：<b>{selected.title}</b></p>
            <label>異議申し立ての理由<select name="reason" required defaultValue="external_community">{requestReportReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}</select></label>
            <label>詳しい内容 <small>任意（「その他」を選ぶ場合は必須）</small><textarea name="details" rows={5} maxLength={1000} placeholder="どの部分に問題があるか、わかる範囲で入力してください。" /></label>
            <p className="report-privacy">運営確認用です。投稿者には申立者の情報を表示しません。</p>
            <button className="submit-button" type="submit" disabled={reportBusy}>{reportBusy ? '送信中…' : '運営へ送る'}</button>
          </form>}
      </Modal>}

      {/* メッセージの一覧から開くやり取り。**ここで完結する。**
          上の帯は相手の顔と名前、案件名は1行に収めて、トークを広く見せる。 */}
      {modal === 'thread' && openChat && <Modal
        title={`${openChat.partnerName}さんとのやり取り`}
        lead=""
        identity={<ThreadIdentity thread={openChat} />}
        onClose={() => { resumeThreadRef.current = false; setModal(null); setOpenChat(null); }}>
        <ThreadIntro thread={openChat}
          onProfile={() => { resumeThreadRef.current = true; void openMember(openChat.partnerId); }}
          onSubject={threadSubjectAction(openChat)} />
        {openChat.locked
          ? <div className="quota-block">
              <p><b>{openChat.partnerName}さんから、あなたにオファーが届いています。</b></p>
              <p>届いたオファーの中身とやり取りは、スタンダードプランでご覧いただけます。
                ご自身から出したオファーのやり取りは、無料のままいつでも読めます。</p>
              <button className="submit-button" onClick={() => { setModal(null); setOpenChat(null); goTab('plan'); }}>プランを見る</button>
            </div>
          : <>
            {/* きっかけになったオファーを、会話の1通目として先頭に置く。
                何の話か分からないまま返事だけ並んでいても、答えようがない。
                **じかのやり取りには、きっかけのオファーが無い**ので出さない。 */}
            {openChat.kind !== 'dm' && <div className={`chat-opener${openChat.offer.mine ? ' is-mine' : ''}`}>
              <p className="chat-opener-kind">
                <b>{openChat.offer.kind === 'self' ? 'オファー' : 'リファラル'}</b>
                <span>{openChat.offer.mine ? 'あなたが送りました' : `${openChat.partnerName}さんから届きました`}</span>
                <time dateTime={openChat.offer.at}>{openChat.offer.at.slice(0, 10).replace(/-/g, '/')}</time>
              </p>
              {openChat.offer.body && <p className="chat-opener-body">{openChat.offer.body}</p>}
            </div>}
            <IntroductionChat introductionId={openChat.chatId} partnerName={openChat.partnerName} heading={false} embedded />
          </>}
      </Modal>}

      {cropSource && <div className="crop-backdrop"><section className="crop-dialog" role="dialog" aria-modal="true" aria-labelledby="crop-title"><header><button onClick={() => setCropSource('')}>キャンセル</button><div><h2 id="crop-title">顔写真を調整</h2><p>指で動かして、顔が中央に来るようにします</p></div><button className="crop-confirm" onClick={confirmCrop} disabled={cropping || !croppedArea}>{cropping ? '処理中' : '決定'}</button></header><div className="crop-stage"><Cropper image={cropSource} crop={crop} zoom={zoom} aspect={1} cropShape="round" showGrid={false} minZoom={1} maxZoom={4} zoomSpeed={0.35} onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, pixels) => setCroppedArea(pixels)} disableAutomaticStylesInjection /></div><div className="crop-controls"><label><span>顔の大きさ</span><input type="range" min="1" max="4" step="0.05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} aria-label="顔写真の拡大率" /><b>{Math.round(zoom * 100)}%</b></label><p>写真を指で動かせます。丸の中がプロフィール写真に表示されます。</p></div></section></div>}
      {detailPhoto && <NeedPhotoViewer src={detailPhoto} onClose={() => setDetailPhoto('')} />}
      {tutorial && <Tutorial onClose={() => setTutorial(false)}
        onFinish={() => { setTutorial(false); showProfileSettings(); }} />}
      <HomeScreenInstallGuide open={homeScreenGuide !== null} onClose={() => {
        if (homeScreenGuide === 'welcome') setModal(current => current ?? 'welcomePost');
        setHomeScreenGuide(null);
      }} />
      {toast && <div className="toast" role="status">{toast}</div>}
  </>);
}

/** 出稿する人に入れてもらう5つのうち、内容の4つ。期間はカレンダーで選ぶ。 */
function AdFields({ offer, draft, onChange, onImage, imageName, keepImage }: {
  offer: AdOffer; draft: AdDraft; onChange: (draft: AdDraft) => void;
  onImage: (event: ChangeEvent<HTMLInputElement>) => void; imageName: string; keepImage?: boolean;
}) {
  return <>
    <label><span>タイトル <small>{offer.titleMax}文字以内</small></span>
      <input value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} maxLength={offer.titleMax} required placeholder="例：内装工事の職人を募集しています" /></label>
    <label><span>説明文 <small>{offer.descriptionMax}文字以内</small></span>
      <textarea value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} maxLength={offer.descriptionMax} rows={4} placeholder="例：都内の店舗改装。継続的にお取引いただける方を募集" /></label>
    <label><span>リンク先 <small>任意・広告を押したときに開くページ</small></span>
      <input value={draft.linkUrl} onChange={(event) => onChange({ ...draft, linkUrl: event.target.value })} maxLength={200} inputMode="url" placeholder="https://example.com" /></label>
    <label className="ad-file"><span>画像 <small>任意・横長（3:2）を推奨</small></span>
      <input type="file" accept="image/*" onChange={onImage} />
      {/* これは押すと写真を選ぶボタン。いま何が載っているかの説明ではなく、
          **押したら何が起きるか**を書く。「現在の画像を使用」だと、押しても
          何も変わらない札に見えてしまう。 */}
      <i>{imageName || (keepImage ? '画像を変更する' : '画像を選択')}</i>
      {keepImage && !imageName && <em className="ad-file-now">いまの画像のままにする場合は、そのまま保存してください</em>}</label>
  </>;
}

/**
 * プラン別にできることの表。
 *
 * **○×は `can()` から作る。** ここに手で書くと、線引きを直したときに
 * 表だけ古いまま残る。実際に止めている判断と同じものを見せることで、
 * 「表ではできると書いてあるのに使えない」を起こさない。
 *
 * 「案件の投稿」は件数を出す行にしてある。いまはどちらも無制限だが、
 * **投稿では課金しないことを表に出しておく**（出す側に壁が無いと分かる）。
 */
function PlanTable({ current }: { current: Plan }) {
  return <div className="plan-table-wrap">
    <table className="plan-table">
      <caption>プランでできること</caption>
      <thead>
        <tr>
          <th scope="col">できること</th>
          {plans.map((plan) => <th scope="col" key={plan} className={plan === current ? 'is-current' : ''}>
            {planCatalog[plan].name}{plan === current && <em>いま</em>}
          </th>)}
        </tr>
      </thead>
      <tbody>
        {planRows.map((row) => <tr key={row.label}>
          <th scope="row">
            <b>{row.label}{row.soon && <em className="plan-table-soon">準備中</em>}</b>
            {row.note && <small>{row.note}</small>}
          </th>
          {plans.map((plan) => {
            const value = row.value(plan);
            return <td key={plan} className={`${plan === current ? 'is-current' : ''}${value === false ? ' is-no' : ''}`}>
              {value === true ? <span aria-label="使えます">○</span>
                : value === false ? <span aria-label="使えません">×</span>
                : <em>{value}</em>}
            </td>;
          })}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

/** 表に出す行。○×は entitlements の `can()` に聞く（ここで判断を持たない）。 */
const planRows: { label: string; note?: string; soon?: boolean; value: (plan: Plan) => boolean | string }[] = [
  { label: '掲示板を見る', value: (plan) => allows(plan, 'view_board') },
  { label: '会員を探す', note: '業種・エリア', value: (plan) => allows(plan, 'member_search') },
  { label: 'リファラルを送る', note: '知り合いの紹介', value: (plan) => allows(plan, 'introduce') },
  { label: '案件の投稿', value: (plan) => planPostLimit(plan) },
  { label: 'オファーを受け取る', note: '中身を読む・返事する', value: (plan) => allows(plan, 'receive_introductions') },
  { label: 'オファーを送る', note: '自社で請け負う', value: (plan) => allows(plan, 'self_offer') },
  // **会話そのものは止めない。回数で切る。** 数えるのは「その月に自分から
  // 新しく話しかけた人数」だけで、返事とすでに話している相手は数えない。
  //
  // この2行は**対にして読ませる。** 「はじめての相手」には上限があり、
  // 「一度話した相手」には無い、という違いが、並べたときに一目で分かる。
  // 見出しは電話の幅で折り返さない長さ（8文字）に収めてある。
  { label: 'メッセージを送る', note: 'はじめての相手へ', value: (plan) => newChatLimit(plan) },
  { label: 'メッセージの返事', note: '一度話した相手へ', value: () => true },
];

/** そのプラン単体で使えるか。期限や招待特典は絡めず、プランの素の力を見る。 */
function allows(plan: Plan, feature: Feature) {
  return can({ plan, planPeriodEnd: '' }, feature);
}

/** 入れた内容が、ホームでどう出るか。掲載と同じ部品で描くので、見えたままが載る。 */
function AdPreview({ draft, fallbackImage = '', by }: { draft: AdDraft; fallbackImage?: string; by: string }) {
  return <div className="ad-preview">
    <p>掲載イメージ</p>
    <AdBanner ad={{ title: draft.title, description: draft.description, imageUrl: draft.imagePreview || fallbackImage, by }} />
  </div>;
}

/**
 * 出し始める日を選ぶカレンダー。満枠の日は押せない。
 * 1ヶ月ずつ送る。何ヶ月ぶんも縦に並べると、どこを見ればいいのか分からなくなる。
 */
/**
 * どこに出るのかを、実際の画面の形で見せる小さな図。
 *
 * 文字で「画面上部」「一覧の上位」と言われても、どこのことか伝わらない。
 * スマホの画面を縮めた絵の中で、その枠だけを色付きで光らせる。
 */
/** 「9月3日」の形。空き状況の一行に添える。 */
function formatDay(date: string) {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

function PlacementDemo({ placement }: { placement: string }) {
  const isBanner = placement === 'banner';
  return <span className="placement-demo" aria-hidden="true">
    <span className={`placement-demo-screen${isBanner ? ' is-banner' : ''}`}>
      {/* バナーは画面のいちばん上に出るので、その上には何も置かない。
          掲示板の上位は、見出しと絞り込みの下に出るので1本だけ残す。 */}
      {!isBanner && <b className="pd-header" />}
      {isBanner
        // バナーは縦長（4:5）。ホームを開いて最初に目に入る面。
        ? <>
            <b className="pd-banner is-here"><i>PR</i></b>
            <b className="pd-card" />
            <b className="pd-card" />
          </>
        // 掲示板の上位は、一覧のいちばん上の3本。上に何も挟まない。
        : <>
            {[0, 1, 2].map((index) => <b key={index} className="pd-card is-here"><i>PR</i></b>)}
            {[3, 4, 5, 6, 7].map((index) => <b key={index} className="pd-card" />)}
          </>}
      <b className="pd-nav" />
    </span>
  </span>;
}

function AdCalendar({ days, startDate, endDate, onPick }: {
  days: AdCalendarDay[]; startDate: string; endDate: string; onPick: (date: string) => void;
}) {
  const months = useMemo(() => {
    const grouped = new Map<string, AdCalendarDay[]>();
    for (const day of days) {
      const key = day.date.slice(0, 7);
      grouped.set(key, [...(grouped.get(key) ?? []), day]);
    }
    return [...grouped.entries()];
  }, [days]);

  // 選んだ日のある月を開いておく。送ったあとは、その月のまま。
  const startIndex = Math.max(0, months.findIndex(([month]) => month === (startDate || '').slice(0, 7)));
  const [page, setPage] = useState(startIndex);
  const at = Math.min(page, months.length - 1);
  const [month, entries] = months[at] ?? ['', []];
  if (!entries.length) return null;

  return <div className="ad-calendar">
    <div className="ad-calendar-nav">
      <button type="button" onClick={() => setPage(at - 1)} disabled={at === 0} aria-label="前の月">‹</button>
      <b>{Number(month.slice(0, 4))}年{Number(month.slice(5))}月</b>
      <button type="button" onClick={() => setPage(at + 1)} disabled={at >= months.length - 1} aria-label="次の月">›</button>
    </div>
    <div className="ad-calendar-week" aria-hidden="true">{weekdayNames.map((name) => <span key={name}>{name}</span>)}</div>
    <div className="ad-calendar-grid">
      {Array.from({ length: weekdayOf(entries[0].date) }, (_, index) => <span key={`pad-${index}`} />)}
      {entries.map((day) => {
        const inPeriod = Boolean(startDate) && day.date >= startDate && day.date <= endDate;
        const full = day.remaining <= 0;
        return <button key={day.date} type="button" disabled={full}
          className={`${day.date === startDate ? 'start ' : ''}${inPeriod ? 'in ' : ''}${full ? 'full' : ''}`.trim()}
          aria-label={`${Number(day.date.slice(5, 7))}月${Number(day.date.slice(8))}日${full ? '・満枠' : `・残り${day.remaining}枠`}`}
          onClick={() => onPick(day.date)}>
          <b>{Number(day.date.slice(8))}</b>
          <i>{full ? '満枠' : day.remaining <= 3 ? `残${day.remaining}` : ''}</i>
        </button>;
      })}
    </div>
    <p className="ad-calendar-legend"><span className="is-start" />掲載開始日<span className="is-in" />掲載期間<span className="is-full" />満枠</p>
  </div>;
}

/* 下のメニューの4つは、同じ 24 の枠・同じ線の太さで描く。
   もとの「ホーム」と「探す」は ⌂ ⌕ という**文字**だった。文字は書体まかせで
   大きさも太さも決まるので、SVGで描いた他の2つと揃わなかった。 */
function HomeIcon() {
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M3.2 11 12 3.6 20.8 11" />
    <path d="M5.6 9.8V20.4h12.8V9.8" />
    <path d="M9.8 20.4v-5.4h4.4v5.4" />
  </svg>;
}

function SearchIcon() {
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <circle cx="10.6" cy="10.6" r="6.9" />
    <path d="m15.7 15.7 4.9 4.9" />
  </svg>;
}

/**
 * やり取りの日付。**今日なら時刻、それ以外は日付。** 一覧では「いつごろの話か」
 * さえ分かればよく、年月日時分を全部出すと数字ばかりで読みにくい。
 */
function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    : `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 案件を投稿する。**四角の中に＋**。
 *
 * もとは大きなオレンジの＋そのものだった。形を引き継いであるので、
 * 今まで押していた人は同じものだと分かるし、はじめての人には
 * 下の「案件を投稿」という名前で伝わる。
 */
/** 個別メッセージ。**吹き出しひとつ**。オファーの受け箱（封筒）と見分ける。 */
function MessageIcon() {
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M20.4 13.2a2.6 2.6 0 0 1-2.6 2.6H9.4L4.9 19.4a.4.4 0 0 1-.65-.32V7.2A2.6 2.6 0 0 1 6.85 4.6h10.95a2.6 2.6 0 0 1 2.6 2.6z" />
    <path d="M8.6 8.9h7.8M8.6 11.9h5.2" />
  </svg>;
}

function PersonIcon() {
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <defs><clipPath id="nav-person-clip"><circle cx="12" cy="12" r="9.4" /></clipPath></defs>
    <circle cx="12" cy="12" r="9.4" />
    <circle cx="12" cy="9.3" r="3.2" />
    <rect x="6.6" y="14.7" width="10.8" height="9" rx="3.2" clipPath="url(#nav-person-clip)" />
  </svg>;
}

function IndustryIcon({ group }: { group: string }) {
  const source = industryIconPaths[group] ?? industryIconPaths['その他'];
  return <i className="industry-icon" style={{ '--icon': `url(${source})` } as CSSProperties} aria-hidden="true" />;
}

function HomeShelf({ title, count, note = '', emptyTitle, emptyText, onMore, children }: { title: string; count: number; note?: string; emptyTitle: string; emptyText: string; onMore: () => void; children: React.ReactNode }) {
  return <section className="home-shelf"><div className="home-section-heading"><div><h2>{title}</h2><p>{count ? `${count}件` : 'まだありません'}</p></div><button onClick={onMore}>もっと見る</button></div>{note && <p className="home-shelf-note">{note}</p>}{count ? <div className="home-card-row">{children}</div> : <div className="home-empty"><span>♡</span><div><b>{emptyTitle}</b><p>{emptyText}</p></div><button onClick={onMore}>探してみる</button></div>}</section>;
}


function MemberRecommendations({ result, onSettings, onRetry, onOpen }: {
  result: { status: 'ready'; configured: boolean; members: RecommendedMember[] } | { status: 'error' } | null;
  onSettings: () => void; onRetry: () => void; onOpen: (id: string) => void;
}) {
  return <section className="home-shelf" aria-labelledby="member-recommendation-title">
    <div className="home-section-heading">
      <div><h2 id="member-recommendation-title">おすすめの会員</h2><p>選んだ業種で活動している会員</p></div>
      <button type="button" onClick={onSettings}>業種を設定</button>
    </div>
    {!result ? <p className="home-shelf-note" role="status">読み込んでいます…</p>
      : result.status === 'error' ? <div className="home-empty">
        <div><b>おすすめの会員を読み込めませんでした</b></div>
        <button type="button" onClick={onRetry}>再試行</button>
      </div>
      : !result.configured ? <p className="home-shelf-note">「おすすめに出したい業種」を選ぶと、その業種の会員がここに表示されます。</p>
      : !result.members.length ? <p className="home-shelf-note">選んだ業種に該当する会員はまだいません。</p>
      : <div className="member-card-list">{result.members.map((member) => <div className="member-card" key={member.id}>
        <button type="button" className="member-card-open" aria-label={`${member.displayName}さんのプロフィールを見る`}
          onClick={() => onOpen(member.id)}>
          <Avatar src={member.avatarUrl} name={member.displayName} className="member-avatar" />
          <span className="member-card-main">
            <b>{member.displayName}</b>
            <small>{member.company || '会社名未設定'}</small>
            <span className="member-card-tags">{member.industries.map((industry) => <i key={industry}>{industry}</i>)}</span>
            <small>おすすめ理由：選んだ「{member.matchedIndustry}」に一致</small>
          </span>
        </button>
      </div>)}</div>}
  </section>;
}

function HomeRequestCard({ need, favorite, onOpen, onFavorite, grid = false }: { need: BoardRequest; favorite: boolean; onOpen: () => void; onFavorite: () => void; grid?: boolean }) {
  const primaryIndustry = need.industryTags[0] || 'その他';
  const primaryGroup = getIndustryGroup(primaryIndustry)?.name ?? 'その他';
  return <article className={grid ? 'home-request-card is-grid' : 'home-request-card'}><button className={favorite ? 'home-heart active' : 'home-heart'} aria-label={favorite ? 'お気に入りから外す' : 'お気に入りに保存'} onClick={onFavorite}>♥</button><button className="home-request-open" onClick={onOpen}>
    <span className={need.thumbUrl ? 'home-request-cover has-photo' : 'home-request-cover'}>{need.thumbUrl
      ? <img src={need.thumbUrl} alt="" loading="lazy" decoding="async" />
      : <><IndustryIcon group={primaryGroup} /><small>{primaryIndustry}</small></>}</span>
    <span className="home-request-copy"><small className="home-request-badges"><b className={`kind ${workBadge(need.workIntent).className}`}>{workBadge(need.workIntent).label}</b>{isNewPost(need.createdAt) && isOpenRequest(need) && <b className="kind is-new">NEW</b>}<span className={isOpenRequest(need) ? 'home-request-status' : 'home-request-status is-ended'}>{listingCardStatusLabel(need)}</span></small><strong>{need.title}</strong><span>{budgetText(need)}</span><em>{need.authorName}</em></span>
  </button></article>;
}

/**
 * その案件に、どれだけ人が動いたか。
 *
 * **中身は出さない。数だけ。** オファーとリファラルの中身は本人と投稿者だけの
 * ものだが、件数まで隠すと掲示板が止まって見える。実際に動いた数を出すほうが、
 * ひとことを並べるより正直で、書く手間もいらない。
 *
 * 0件のときは「0」と書かない。数字の0は、動きが無いことを言うより先に
 * 「ここは寂れている」と読まれてしまう。かわりに、いちばんに動ける場だと伝える。
 */
function ActivityCounts({ need, size = 'card' }: { need: BoardRequest; size?: 'card' | 'detail' | 'row' }) {
  if (need.offerCount + need.referralCount === 0) {
    // 一覧の行では、まだ動きが無いことを長い文で言わない。1行の高さが
    // 増えるだけで、読み手が得るものが無い。
    return size === 'row' ? <p className="activity-counts is-quiet is-row">オファー 0</p>
      : <p className={`activity-counts is-quiet is-${size}`}>まだ誰も動いていません。いちばんに動けます。</p>;
  }
  return <p className={`activity-counts is-${size}`}
    aria-label={`オファー${need.offerCount}件、リファラル${need.referralCount}件`}>
    {need.offerCount > 0 && <span className="is-offer"><b>{need.offerCount}</b>件のオファー</span>}
    {need.referralCount > 0 && <span className="is-referral"><b>{need.referralCount}</b>件のリファラル</span>}
  </p>;
}

/**
 * 下から出るシート。
 *
 * `full` を渡すと**画面いっぱいの高さ**になる。ルーレットのように、
 * 絵と結果とボタンが縦に並んで初めて成り立つものは、いつもの高さ（画面の
 * 9割）だと中身が見切れて、回した結果を見るのにスクロールが要る。
 */
function Modal({ title, lead, onClose, children, full = false, iconOnly = false, action, identity }: { title: React.ReactNode; lead: string; onClose: () => void; children: React.ReactNode; full?: boolean; iconOnly?: boolean; action?: React.ReactNode; identity?: React.ReactNode }) {
  const compact = iconOnly || !!identity;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}><section className={`modal${full ? ' is-full' : ''}${compact ? ' is-icon-only' : ''}${identity ? ' is-chat' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-top"><button className="modal-back" onClick={onClose} aria-label={compact ? '戻る' : '閉じる'}>‹</button>{identity}{action}</div><div className="modal-scroll">{compact ? <h2 id="modal-title" className="visually-hidden">{title}</h2> : <><h2 id="modal-title">{title}</h2><p className="modal-lead">{lead}</p></>}{children}</div></section></div>;
}
function Avatar({ src, name, className }: { src: string; name: string; className: string }) { return <span className={className}>{src ? <img src={src} alt={`${name}さんの顔写真`} /> : <span>{name.slice(0, 1)}</span>}</span>; }
function ThreadIdentity({ thread }: { thread: MessageThread }) {
  return <div className="thread-identity">
    <Avatar src={thread.partnerAvatarUrl} name={thread.partnerName} className="thread-identity-avatar" />
    <p>
      <b>{thread.partnerName}</b>
      <small>{thread.kind === 'dm' ? 'メッセージ' : thread.title}</small>
    </p>
  </div>;
}
function ThreadIntro({ thread, onProfile, onSubject }: { thread: MessageThread; onProfile: () => void; onSubject?: () => void }) {
  return <div className="thread-intro">
    <Avatar src={thread.partnerAvatarUrl} name={thread.partnerName} className="thread-intro-avatar" />
    <b>{thread.partnerName}</b>
    {!!thread.partnerCompany && <small>{thread.partnerCompany}</small>}
    <button type="button" className="thread-profile-button" onClick={onProfile}>プロフィールを見る</button>
    <p className="thread-intro-note">{thread.partnerName}さんとのやり取りです。<br />ほかの会員には見えません。</p>
    {thread.kind !== 'dm' && !!thread.title && (onSubject
      ? <button type="button" className="thread-subject-link" onClick={onSubject}>{thread.kind === 'ad' ? '広告' : '案件'}：{thread.title}</button>
      : <p className="thread-subject-quiet">{thread.kind === 'ad' ? '広告' : '案件'}：{thread.title}</p>)}
  </div>;
}
/**
 * 画面に出すプラン名。**管理画面の一覧と同じ言い方にそろえる。**
 * 別々に書くと、また片方だけ直して食い違う。
 */
function planName(stats: { plan: Plan; adminPlan: boolean; campaignPlan: boolean }) {
  // キャンペーン中でも名前に添え書きしない。すぐ上にキャンペーンの枠が
  // 出ていて同じことを2回言うし、名前が長くなると右の「今月の投稿」が
  // 縦積みに折り返して読めなくなる。
  if (stats.adminPlan) return `${planCatalog[stats.plan].name}（管理者特典）`;
  return planCatalog[stats.plan].name;
}

/**
 * 投稿の種類。**知らない値でも落とさない。** DBに古い値が残っていても、
 * 一覧が真っ白になるより、そのまま出したほうがよい。
 */


function RequestLinkCopy({ url }: { url: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  if (!url) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }
  return <div className="request-link-tools">
    <button type="button" className="detail-heart" onClick={() => void copy()}>案件URLをコピー</button>
    {copyState === 'copied' && <span role="status">コピーしました</span>}
    {copyState === 'manual' && <label>案件URL（選択してコピー）
      <input type="url" value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
    </label>}
  </div>;
}

function ProfileIndustryField({ id, label, note, selected, draft, error, submitOnEnter = false, onDraft, onAdd, onRemove }: {
  id: string; label: string; note: string; selected: string[]; draft: string; error: string; submitOnEnter?: boolean;
  onDraft: (value: string) => void; onAdd: (value?: string) => void; onRemove: (value: string) => void;
}) {
  return <fieldset id={id} className="tag-field profile-tag-field profile-industry-free">
    <legend>{label} <small>{note}</small></legend>
    <p>選択肢は使わず、業種名を自由に入力します。入力した言葉で案件や会員を照合します。</p>
    <div className="profile-industry-entry">
      <input type="text" value={draft} maxLength={40} placeholder="例：楽器の修理" aria-label={label}
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => { if (submitOnEnter && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onAdd(event.currentTarget.value); } }} />
      <button type="button" onClick={() => onAdd()}>追加する</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {selected.length > 0 && <div className="selected-industry-list">{selected.map((value) =>
      <button type="button" key={value} onClick={() => onRemove(value)} aria-label={`${label}から${value}を削除`}>{value} ×</button>)}</div>}
  </fieldset>;
}

function MessageSwipeItem({ thread, pinned, onOpen, onProfile, onPin, onHide, onMenu }: {
  thread: MessageThread; pinned: boolean; onOpen: () => void; onProfile: () => void; onPin: () => void; onHide: () => void; onMenu: () => void;
}) {
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const dragging = useRef(false);
  const offsetRef = useRef(0);
  const [offset, setOffset] = useState(0);
  function setOff(value: number) {
    offsetRef.current = value;
    setOffset(value);
  }
  function settle() {
    const current = offsetRef.current;
    startX.current = null;
    startY.current = null;
    dragging.current = false;
    if (current > 40) setOff(92);
    else if (current < -40) setOff(-92);
    else setOff(0);
  }
  return <li className="message-swipe">
    <button type="button" className="message-swipe-pin" onClick={() => { setOff(0); onPin(); }}>{pinned ? '固定を解除' : '固定する'}</button>
    <button type="button" className="message-swipe-hide" onClick={() => { setOff(0); onHide(); }}>一覧から削除</button>
    <div className="message-swipe-body" style={{ transform: `translateX(${offset}px)` }}
      onPointerDown={(event) => {
        startX.current = event.clientX;
        startY.current = event.clientY;
        dragging.current = false;
      }}
      onPointerMove={(event) => {
        if (startX.current == null || startY.current == null) return;
        const dx = event.clientX - startX.current;
        const dy = event.clientY - startY.current;
        if (!dragging.current) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          if (Math.abs(dy) > Math.abs(dx) + 4) {
            startX.current = null;
            return;
          }
          dragging.current = true;
          // Capture only after horizontal drag, preserving the child buttons' normal clicks.
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        event.preventDefault();
        setOff(Math.max(-92, Math.min(92, dx)));
      }}
      onPointerUp={settle}
      onPointerCancel={settle}>
      <button className="message-face" onClick={() => { if (offset) { setOff(0); return; } onProfile(); }}
        aria-label={`${thread.partnerName}さんのプロフィールを見る`}>
        <Avatar src={thread.partnerAvatarUrl} name={thread.partnerName} className="member-avatar" />
      </button>
      <div className={thread.unread ? 'message-row is-unread' : 'message-row'}>
        <button type="button" className="message-main" onClick={() => { if (offset) { setOff(0); return; } onOpen(); }} aria-label={`${thread.partnerName}さんとの会話`}>
          <b>{pinned ? '📌 ' : ''}{thread.partnerName}{thread.partnerCompany && <small>{thread.partnerCompany}</small>}</b>
          {thread.kind!=='dm'&&<em>{thread.kind==='ad'?'広告':'案件'}：{thread.title}</em>}
          <p className={thread.locked ? 'is-locked' : ''}>
            {thread.locked ? 'スタンダードプランで中身を読めます' : thread.lastBody}</p>
        </button>
        <span className="message-side">
          <time dateTime={thread.lastAt}>{shortDate(thread.lastAt)}</time>
          {thread.unread > 0 && <i className="message-unread">{thread.unread}</i>}
          <button type="button" className="message-more" onClick={(event) => { event.stopPropagation(); onMenu(); }} aria-label={`${thread.partnerName}さんとの会話の操作`}>⋯</button>
        </span>
      </div>
    </div>
  </li>;
}

function isOpenRequest(need: BoardRequest) {
  return isRecruiting(need);
}
/**
 * 投稿されてから間もないものに付ける印の長さ。**出した時刻から72時間。**
 *
 * 日付が変わったところで消すと、夜に出した投稿だけ新着でいられる時間が
 * 極端に短くなる（23時に出せば1時間で消える）。出した時刻から数えれば、
 * いつ出しても同じだけ新着でいられる。
 */
const NEW_POST_HOURS = 72;

/** 投稿から NEW_POST_HOURS 以内か。日付が壊れている古いデータは false。 */
function isNewPost(createdAt: string) {
  const posted = new Date(createdAt).getTime();
  return Number.isFinite(posted) && Date.now() - posted < NEW_POST_HOURS * 3600000;
}


async function makeCroppedPhoto(source: string, area: Area, originalName: string) {
  const image = await loadPhoto(source);
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 800;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high';
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, 800, 800);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Image conversion failed')), 'image/jpeg', 0.9));
  const baseName = originalName.replace(/\.[^.]+$/, '').slice(0, 50) || 'profile';
  return new File([blob], `${baseName}-cropped.jpg`, { type: 'image/jpeg' });
}

function loadPhoto(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image); image.onerror = () => reject(new Error('Image load failed')); image.src = source;
  });
}
