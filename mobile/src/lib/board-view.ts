// Web の掲示板（app/BoardClient.tsx）と同じ見分け方。
// 一覧やバッジは「仕事を出す／仕事を探す」。投稿フォームだけ発注・受注を添える。
// 保存値の category は変えない。
import { membershipFeatures } from './membership-plan';
import { areaMatchesPrefecture, areaMatchesRegion } from '../constants/areas';
import { budgetBands } from '../constants/budget-options';
import { getIndustryGroup, matchesIndustry } from '../constants/industries';
import { industryKeywordMatches } from './industry-keywords';
import { isRecruiting } from './listing-deadline';

export type WorkIntent = 'offer-work' | 'seek-work';

export const workIntentOptions = {
  'offer-work': { label: '仕事を出す', formLabel: '仕事を出す(発注する)', tone: 'project' as const, summary: '頼みたいことを投稿する', detail: '仕事をお願いする人や業者を探すとき。見積もりや相談からでも投稿できます。', example: 'ホームページを作れる人、来月引っ越し作業ができる業者を探しています。' },
  'seek-work': { label: '仕事を探す', formLabel: '仕事を探す(受注する)', tone: 'collab' as const, summary: '自社のサービスのお客様を探す', detail: '自分がサービスを提供する側で、お客様や利用者と出会いたいとき。', example: '福利厚生に導入しませんか？／BARを時間貸ししています。' },
};

export const workIntentKeys: WorkIntent[] = ['offer-work', 'seek-work'];

export function workIntentFor(value: unknown): WorkIntent {
  return value === 'offer-work' ? 'offer-work' : 'seek-work';
}

export function workIntentLabel(value: unknown) {
  return workIntentOptions[workIntentFor(value)].label;
}

export type BoardItem = {
  id: string;
  workIntent?: string;
  category?: string;
  title: string;
  description: string;
  industryTags: string[];
  keywords?: string[];
  budgetBand: string;
  budgetLabel: string;
  area: string;
  authorBusinessArea?: string;
  status: string;
  deadline: string;
  mine: boolean;
  sample?: boolean;
  promoUntil?: string;
  promoIndustry?: string;
};

export function isOpenRequest(item: { status: string; deadline: string }, now = Date.now()) {
  return isRecruiting(item, new Date(now).toISOString().slice(0, 10));
}

export function budgetText(item: { budgetBand: string; budgetLabel: string }) {
  const band = item.budgetBand in budgetBands ? budgetBands[item.budgetBand] : '';
  if (band && item.budgetLabel) return `${band}（${item.budgetLabel}）`;
  return band || item.budgetLabel || '応相談';
}

export function industryGroupNames(values: readonly string[]) {
  const names = new Set<string>();
  for (const value of values) {
    const group = getIndustryGroup(value)?.name;
    if (group) names.add(group);
  }
  return names;
}

function areaOf(item: BoardItem, filter: string) {
  return matchesArea(item, filter);
}

function matchesArea(item: BoardItem, filter: string) {
  if (filter === 'all') return true;
  const area = item.area || item.authorBusinessArea || '';
  if (filter.startsWith('pref:')) return areaMatchesPrefecture(area, filter.slice(5));
  if (filter.startsWith('region:')) return areaMatchesRegion(area, filter.slice(7));
  return areaMatchesRegion(area, filter);
}

export type BoardFilters = {
  status: 'open' | 'closed' | 'all';
  intent: 'all' | WorkIntent;
  budget: string;
  area: string;
  industry: string;
};

export function filterBoard<T extends BoardItem>(items: T[], filters: BoardFilters, now = Date.now()) {
  const statusMatched = items.filter((item) => filters.status === 'all' || (filters.status === 'open') === isOpenRequest(item, now));
  const matched = statusMatched.filter((item) =>
    (filters.intent === 'all' || workIntentFor(item.workIntent) === filters.intent)
    && (filters.budget === 'all' || item.budgetBand === filters.budget)
    && areaOf(item, filters.area)
    && matchesIndustry(item.industryTags, filters.industry));
  if (filters.industry === 'all') return { shown: matched, statusMatched };
  const stamp = new Date(now).toISOString();
  const promoted = (item: BoardItem) => (item.promoUntil ?? '') > stamp && matchesIndustry([item.promoIndustry ?? ''], filters.industry);
  return {
    shown: [...matched].sort((a, b) => Number(promoted(b)) - Number(promoted(a))),
    statusMatched,
  };
}

export type RecommendationKeywords = { collaboration: string[]; customer: string[] };

export const emptyRecommendationKeywords: RecommendationKeywords = { collaboration: [], customer: [] };

function normalizeKeyword(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

export function matchingRecommendationKeyword(
  request: { title: string; description: string; industryTags: readonly string[]; keywords?: readonly string[] },
  prefs: RecommendationKeywords,
) {
  const text = [request.title, request.description, ...request.industryTags, ...(request.keywords ?? [])].map(normalizeKeyword);
  return [...prefs.collaboration, ...prefs.customer].find((keyword) => keyword && text.some((field) => field.includes(keyword)));
}

export function recommendBoard<T extends BoardItem>(items: T[], notifyIndustries: readonly string[], keywords: RecommendationKeywords, now = Date.now()) {
  const inGroup = (item: BoardItem) => notifyIndustries.some((industry) =>
    (getIndustryGroup(industry) && matchesIndustry(item.industryTags, getIndustryGroup(industry)!.name))
    || industryKeywordMatches([item.title, item.description, ...item.industryTags, ...(item.keywords ?? [])], industry));
  const offerable = items.filter((item) => !item.mine && isOpenRequest(item, now));
  const keywordMatches = new Set(offerable.filter((item) => !item.sample && matchingRecommendationKeyword(item, keywords)).map((item) => item.id));
  const matched = [
    ...offerable.filter((item) => keywordMatches.has(item.id)),
    ...offerable.filter((item) => !keywordMatches.has(item.id) && inGroup(item)),
  ];
  return {
    recommended: (matched.length ? matched : offerable).slice(0, 12),
    recommendedAll: matched,
    recommendFallback: matched.length === 0 && offerable.length > 0,
    ownMatching: items.filter((item) => item.mine && isOpenRequest(item, now) && inGroup(item)).length,
  };
}

export type AdListItem = { id: string; placement: string; industry: string };

export function pickListAds<T extends AdListItem>(ads: T[], memberIndustries: readonly string[], lookingAt: string, limit = 3) {
  const groups = industryGroupNames(memberIndustries);
  const looking = getIndustryGroup(lookingAt)?.name ?? '';
  const listed = ads.filter((ad) => ad.placement === 'list');
  const fits = (ad: T) => Boolean(ad.industry) && (groups.has(ad.industry) || ad.industry === looking);
  // 業種を指定した広告はその業種の方に先に出す。合う広告が枠に足りなければ、ほかの広告も出す。
  return [...listed].sort((a, b) => Number(fits(b)) - Number(fits(a))).slice(0, limit);
}

export function orderBannerAds<T extends { placement?: string; industry: string }>(ads: T[], memberIndustries: readonly string[]) {
  const groups = industryGroupNames(memberIndustries);
  const banners = ads.filter((ad) => (ad.placement || 'banner') === 'banner');
  const fits = (ad: T) => Boolean(ad.industry) && groups.has(ad.industry);
  return [...banners].sort((a, b) => Number(fits(b)) - Number(fits(a)));
}

export function adState(ad: { status: string; startDate: string; endDate: string; title: string }, today = new Date().toISOString().slice(0, 10)) {
  if (ad.status === 'stopped') return { label: '掲載停止中', live: false };
  if (ad.endDate && ad.endDate < today) return { label: '掲載終了', live: false };
  if (ad.startDate > today) return { label: '掲載予定', live: false };
  return { label: ad.title ? '掲載中' : '内容が未入力', live: true };
}

export function placementName(placement: string) {
  if (placement === 'list') return '仕事の掲示板の上位';
  return '画面上部のバナー';
}

export { adSlotRemainLabel } from './ad-slot-remain';

// 旧テスト・クライアント契約との互換のため残す。新しい会員UIは contractedMembershipLabel を使う。
export function planLabel(plan: string, campaign: boolean) {
  if (campaign || plan === 'standard') return 'スタンダード';
  return '無料';
}

export function canSendSelfOffer(plan: string, campaign: boolean) {
  return campaign || plan !== 'free';
}

export function memberNoLabel(memberNo: number) {
  return memberNo > 0 ? `TSK-${String(memberNo).padStart(4, '0')}` : '';
}

const NEW_POST_HOURS = 72;

export function isNewPost(createdAt: string, now = Date.now()) {
  const posted = new Date(createdAt).getTime();
  return Number.isFinite(posted) && now - posted < NEW_POST_HOURS * 3600000;
}

export function daysLeft(value: string, now = Date.now()) {
  if (!value || value.startsWith('9999-')) return 0;
  const deadline = new Date(`${value}T23:59:59+09:00`).getTime();
  return Math.max(0, Math.ceil((deadline - now) / 86400000));
}

export function formatRange(startDate: string, endDate: string) {
  const [, startMonth, startDay] = startDate.split('-');
  const [, endMonth, endDay] = endDate.split('-');
  return `${Number(startMonth)}月${Number(startDay)}日〜${Number(endMonth)}月${Number(endDay)}日`;
}

export function formatDay(date: string) {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

export function shiftDate(date: string, days: number) {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

export function shortDate(value: string, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    : `${date.getMonth() + 1}/${date.getDate()}`;
}

export function campaignUntilLabel(until: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(until);
  if (!match) return '';
  return `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日`;
}

export function descriptionLimit(level: number) {
  return membershipFeatures({level,paid:false}).descriptionLimit;
}

export const PHOTO_LIMIT_TOP = 5;

export function photoLimit(level: number) {
  return membershipFeatures({level,paid:false}).photoLimit;
}

export function canPostVideo(level: number) {
  return membershipFeatures({level,paid:false}).canPostVideo;
}

export function adTone(ad: { status: string; startDate: string; endDate: string; title: string }, today = new Date().toISOString().slice(0, 10)) {
  if (ad.status === 'stopped') return { label: '掲載停止中', tone: 'stopped' as const, editable: false, extendable: false, live: false };
  // 終わった枠も内容は直せる。空き枠があれば延長（再掲載）もできる。
  if (ad.endDate && ad.endDate < today) return { label: '掲載終了', tone: 'past' as const, editable: true, extendable: true, live: false };
  if (ad.startDate > today) return { label: '掲載予定', tone: 'soon' as const, editable: true, extendable: true, live: false };
  return { label: ad.title ? '掲載中' : '内容が未入力', tone: ad.title ? 'live' as const : 'todo' as const, editable: true, extendable: true, live: true };
}

export const endedAdEditNote = '掲載は終わっています。タイトルや説明文などの内容は編集できます。空き枠があれば、掲載期間を延ばして再掲載できます。内容を保存しただけでは、掲載は再開しません。';

export type ProfileDraft = {
  displayName: string;
  nameKana: string;
  company: string;
  companyKana: string;
  venue: string;
  positionTitle: string;
  businessArea: string;
  industries: string[];
  notifyIndustries: string[];
  annualRevenueBand: string;
  facebookUrl: string;
  companyPr: string;
  avatarUrl: string;
};

export function profileDraftFromStats(stats: {
  displayName?: string;
  nameKana?: string;
  company?: string;
  companyKana?: string;
  venue?: string;
  positionTitle?: string;
  businessArea?: string;
  industries?: string[];
  primaryIndustry?: string;
  notifyIndustries?: string[];
  annualRevenueBand?: string;
  facebookUrl?: string;
  companyPr?: string;
  avatarUrl?: string;
}): ProfileDraft {
  const industries = stats.industries?.length ? stats.industries : (stats.primaryIndustry ? [stats.primaryIndustry] : []);
  return {
    displayName: stats.displayName ?? '',
    nameKana: stats.nameKana ?? '',
    company: stats.company ?? '',
    companyKana: stats.companyKana ?? '',
    venue: stats.venue ?? '',
    positionTitle: stats.positionTitle ?? '',
    businessArea: stats.businessArea ?? '',
    industries,
    notifyIndustries: stats.notifyIndustries ?? [],
    annualRevenueBand: stats.annualRevenueBand ?? '',
    facebookUrl: stats.facebookUrl ?? '',
    companyPr: stats.companyPr ?? '',
    avatarUrl: stats.avatarUrl ?? '',
  };
}
