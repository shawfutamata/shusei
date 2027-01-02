import Constants from 'expo-constants';
import type { ProfileDesign } from '@/constants/profile-design';
import * as SecureStore from 'expo-secure-store';
import { SessionHttpError } from './session-actions';
const tokenKey = 'member-hub-session-token';
export const apiBaseUrl = String(Constants.expoConfig?.extra?.apiBaseUrl || '').replace(/\/$/, '');
export async function getSessionToken() { return SecureStore.getItemAsync(tokenKey); }

/**
 * 会員だけが見られる画像（トップバナーの広告など）をexpo-imageに渡す形にする。
 * APIと同じくBearerを付けないと401になるため、URLだけでは足りない。
 */
export type ApiImageSource = { uri: string; headers?: Record<string, string> };
export async function apiImageSource(path: string): Promise<ApiImageSource | null> {
  if (!path) return null;
  const token = await getSessionToken();
  return { uri: `${apiBaseUrl}${path}`, headers: token ? { authorization: `Bearer ${token}` } : undefined };
}
export async function saveSessionToken(token: string) { await SecureStore.setItemAsync(tokenKey, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); }
export async function clearSessionToken() { await SecureStore.deleteItemAsync(tokenKey); }
// 読込は15秒、書込は画像を考慮して60秒。曖昧な失敗で書込を自動再送しない。
export async function apiFetch<T>(path: string, init: RequestInit = {}, timeoutMs = (init.method ?? 'GET').toUpperCase() === 'GET' ? 15000 : 60000): Promise<T> {
  const token = await getSessionToken();
  const controller = new AbortController();
  const source = init.signal;
  const cancel = () => controller.abort();
  if (source?.aborted) cancel(); else source?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(`${apiBaseUrl}${path}`, { ...init, signal: controller.signal, headers: { accept: 'application/json', ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers } });
    let data: unknown;
    try { data = await response.json(); } catch {
      if (!response.ok) throw new SessionHttpError('通信に失敗しました。', response.status);
      throw new Error('サーバーの応答を読み込めませんでした。もう一度お試しください。');
    }
    const error = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : '';
    if (!response.ok) throw new SessionHttpError(error || '通信に失敗しました。', response.status);
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0 || error) throw new Error(error || 'サーバーの応答を読み込めませんでした。');
    return data as T;
  } catch (error) {
    if (controller.signal.aborted && !source?.aborted) throw new Error('通信に時間がかかっています。通信環境を確認してください。');
    throw error;
  } finally { clearTimeout(timeout); source?.removeEventListener('abort', cancel); }
}
function ensureArray(value: unknown): asserts value is unknown[] {
  if (!Array.isArray(value)) throw new Error('サーバーの応答を読み込めませんでした。');
}
function validateChatMessages(value: { messages: ChatMessage[] }) {
  ensureArray(value.messages);
  if (value.messages.some(m => !m || typeof m.id !== 'string' || typeof m.body !== 'string' || typeof m.createdAt !== 'string' || typeof m.mine !== 'boolean')) throw new Error('メッセージの応答を読み込めませんでした。');
  return value;
}
function validateThreads(result: { threads: MessageThread[]; unread: number }) {
  ensureArray(result.threads);
  if (!Number.isFinite(result.unread)) throw new Error('メッセージの応答を読み込めませんでした。');
  return result;
}
export const authApi = {
  requestCode: (email: string) => apiFetch<{ ok: true }>('/api/mobile/auth/request-code', { method: 'POST', body: JSON.stringify({ email }) }),
  verifyCode: (email: string, code: string) => apiFetch<{ token: string; expiresAt: string; user: AppUser }>('/api/mobile/auth/verify-code', { method: 'POST', body: JSON.stringify({ email, code }) }),
  exchangeOAuth: (code: string, state: string) => apiFetch<{ token: string; expiresAt: string; user: AppUser }>('/api/mobile/auth/oauth-exchange', { method: 'POST', body: JSON.stringify({ code, state }) }),
  lineConfig: () => apiFetch<{ login?: boolean; signup?: boolean }>('/api/auth/line/config'),
  session: async () => {
    const result = await apiFetch<{ user: AppUser; membership: MembershipAccess }>('/api/mobile/auth/session', {}, 10000);
    if (!result?.user?.userId || typeof result.membership?.canUseApp !== 'boolean') throw new Error('ログイン状態を確認できませんでした。');
    return result;
  },
  logout: () => apiFetch<{ ok: true }>('/api/mobile/auth/session', { method: 'DELETE' }, 3000),
  deleteAccount: () => apiFetch<{ done: boolean; pending: boolean; status: string; message: string }>('/api/mobile/account', { method: 'DELETE' }),
};
export type AdSlot = {
  id: string; startDate: string; endDate: string; title: string; description: string; linkUrl: string; imageUrl: string;
  status: string; placement: string; industry: string; memberName: string; memberCompany: string; memberId: string;
  mine: boolean; viewCount: number; clickCount: number;
};

// 掲載の成果を数える。金額には触れないので、アプリから呼んでよい（App Store 3.1.1）。
export const adApi = {
  track: (payload: { views?: string[]; clicks?: string[] }) => apiFetch<{ ok: true }>('/api/ads/track', { method: 'POST', body: JSON.stringify(payload) }),
};

export const pushApi = {
  save: (token: string, platform: string, ownerId: string) => apiFetch<{ ok: true }>('/api/mobile/push', { method: 'POST', body: JSON.stringify({ token, platform, ownerId }) }, 10000),
  remove: (token: string, ownerId: string) => apiFetch<{ ok: true }>('/api/mobile/push', { method: 'DELETE', body: JSON.stringify({ token, ownerId }) }, 3000),
};
export type AppUser = { userId: string; email: string; displayName: string; fullName: string | null };
export type MembershipAccess = { status: 'invited' | 'active' | 'past_due' | 'canceled'; source: 'direct_contract' | 'organization_contract'; currentPeriodEnd: string | null; organizationId: string | null; canUseApp: boolean };

export type BoardRequest = {
  id: string; thumbUrl: string; imageUrl: string; imageUrls: string[]; videoUrl: string;
  category: 'project' | 'collaboration' | 'consultation'; workIntent?: 'offer-work' | 'seek-work';
  title: string; description: string; budgetLabel: string; budgetBand: string; area: string;
  industryTags: string[]; keywords: string[]; deadline: string; status: string; createdAt: string; myIntroCount: number;
  pinnedUntil: string; extendedAt: string; promoIndustry: string; promoUntil: string; mine: boolean;
  authorName: string; authorCompany: string; authorVenue: string; authorPositionTitle: string;
  authorBusinessArea: string; authorRevenueBand: string; authorAvatarUrl: string; authorFacebookUrl: string;
  introCount: number; offerCount: number; referralCount: number; sample: boolean;
};

export type MemberStats = {
  memberId: string; memberNo: number; displayName: string; nameKana: string; venue: string; company: string;
  companyKana: string; positionTitle: string; businessArea: string; primaryIndustry: string; industries: string[];
  notifyIndustries: string[]; annualRevenueBand: string; facebookUrl: string; companyPr: string; avatarUrl: string;
  introCount: number; receivedIntroCount: number; inviteCount: number; dealCount: number; rank: string; level: number;
  nextRankAt: number; plan: 'free' | 'standard'; paid: boolean; adminPlan: boolean; contractedPlan: 'free' | 'standard';
  bonusPlan: 'free' | 'standard'; bonusPeriodEnd: string; planPeriodEnd: string; campaignPlan: boolean;
  campaignUntil: string; requestsThisMonth: number; requestLimit: number; termsAgreedAt?: string;
};

export type BoardPayload = { requests: BoardRequest[]; stats: MemberStats; ads: AdSlot[]; dashboardHref?: string };

export type MessageThread = {
  key: string; kind: 'intro' | 'ad' | 'dm'; chatId: string; requestId: string; title: string; locked: boolean;
  partnerId: string; partnerName: string; partnerCompany: string; partnerAvatarUrl: string; lastBody: string;
  lastAt: string; unread: number; offer: { kind: 'self' | 'referral'; body: string; at: string; mine: boolean };
};

export type ChatMessage = {
  id: string; body: string; createdAt: string; senderName: string; senderAvatarUrl: string; mine: boolean;
  imageUrl: string; imageExpired: boolean;
};

export type MemberCard = {
  id: string; displayName: string; company: string; positionTitle: string; businessArea: string;
  primaryIndustry: string; industries: string[]; avatarUrl: string; rank: string; level: number;
  openRequests: number; mine: boolean;
};

export type MemberProfile = {
  id: string; displayName: string; company: string; positionTitle: string; venue: string; businessArea: string;
  primaryIndustry: string; industries: string[]; facebookUrl: string; avatarUrl: string; companyPr: string;
  rank: string; level: number; introCount: number; joinedAt: string;
  followingCount:number; followerCount:number; following:boolean; postCount:number; design:ProfileDesign;
  requests: { id: string; title: string; category: string; workIntent?: string; deadline: string; budgetBand: string; budgetLabel: string; area: string; industryTags: string[]; thumbUrl: string }[];
};

export type MyRequest = {
  id: string; category: string; workIntent?: string; title: string; description: string; budgetLabel: string;
  budgetBand: string; area: string; industryTags: string[]; keywords: string[]; deadline: string; status: string; createdAt: string;
  extendedAt: string; introCount: number; offerCount: number; referralCount: number; thumbUrl: string;
  imageCount: number; hasVideo: boolean;
};

export type ReceivedIntroduction = {
  id: string; requestId: string; requestTitle: string; requestCategory: string; source: 'request' | 'ad';
  kind: 'referral' | 'self'; locked: boolean; personName: string; personCompany: string; relationship: string;
  fitReason: string; status: string; createdAt: string; introducerName: string; introducerCompany: string;
  introducerVenue: string;
};

export type RecommendationKeywords = { collaboration: string[]; customer: string[] };

export const boardApi = {
  load: async () => { const value = await apiFetch<BoardPayload>('/api/board'); ensureArray(value.requests); ensureArray(value.ads); if (!value.stats || typeof value.stats.memberId !== 'string') throw new Error('会員情報を読み込めませんでした。'); return value; },
  create: (body: Record<string, unknown> | FormData) => apiFetch<{ id: string; reached: number }>('/api/board', { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
};

export const messageApi = {
  list: () => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages').then(validateThreads),
  markRead: (key: string) => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages', { method: 'POST', body: JSON.stringify({ key }) }).then(validateThreads),
  hide: (key: string) => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages', { method: 'DELETE', body: JSON.stringify({ key }) }).then(validateThreads),
  read: async (chatId: string) => { const value = await apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`); return validateChatMessages(value); },
  send: (chatId: string, body: string) => apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body: JSON.stringify({ body }) }).then(validateChatMessages),
  sendForm: (chatId: string, body: FormData) => apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body }).then(validateChatMessages),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/messages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export const memberApi = {
  search: async (query: { q?: string; industry?: string; prefecture?: string }, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.industry && query.industry !== 'all') params.set('industry', query.industry);
    if (query.prefecture && query.prefecture !== 'all') params.set('prefecture', query.prefecture);
    const suffix = params.toString();
    const value = await apiFetch<{ members: MemberCard[] }>(`/api/members${suffix ? `?${suffix}` : ''}`, { signal }); ensureArray(value.members); return value;
  },
  profile: (id: string) => apiFetch<MemberProfile>(`/api/members/${encodeURIComponent(id)}`),
  recommendations: () => apiFetch<{ configured: boolean; members: { id: string; displayName: string; company: string; industries: string[]; matchedIndustry: string; avatarUrl?: string }[] }>('/api/members/recommendations'),
};

export const keywordApi = {
  load: async () => { const value = await apiFetch<{ keywords: RecommendationKeywords }>('/api/recommendation-keywords'); ensureArray(value.keywords?.collaboration); ensureArray(value.keywords?.customer); return value; },
  save: (keywords: { collaboration: string; customer: string }) => apiFetch<{ keywords: RecommendationKeywords }>('/api/recommendation-keywords', { method: 'PUT', body: JSON.stringify(keywords) }),
};

export const introductionApi = {
  list: () => apiFetch<{ introductions: ReceivedIntroduction[]; sent: ReceivedIntroduction[] }>('/api/introductions'),
  send: (body: Record<string, unknown>) => apiFetch<{ id: string }>('/api/introductions', { method: 'POST', body: JSON.stringify(body) }),
};

export const requestApi = {
  mine: () => apiFetch<{ requests: MyRequest[] }>('/api/my-requests'),
  update: (id: string, body: Record<string, unknown> | FormData) => apiFetch<{ ok: true }>(`/api/requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: body instanceof FormData ? body : JSON.stringify(body) }),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/requests/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  extend: (id: string) => apiFetch<{ ok: true }>(`/api/requests/${encodeURIComponent(id)}/extend`, { method: 'POST', body: JSON.stringify({}) }),
  report: (id: string, reason: string, details: string) => apiFetch<{ ok: true }>(`/api/requests/${encodeURIComponent(id)}/report`, { method: 'POST', body: JSON.stringify({ reason, details }) }),
};

export const safetyApi = {
  blocks: () => apiFetch<{ members: { id: string; displayName: string; company: string }[] }>('/api/blocks'),
  block: (memberId: string) => apiFetch<{ ok: true }>('/api/blocks', { method: 'POST', body: JSON.stringify({ memberId }) }),
  unblock: (memberId: string) => apiFetch<{ ok: true; members: { id: string; displayName: string; company: string }[] }>('/api/blocks', { method: 'DELETE', body: JSON.stringify({ memberId }) }),
  report: (targetKind: 'member' | 'message', targetId: string, reason: string, details: string) => apiFetch<{ ok: true }>('/api/reports', { method: 'POST', body: JSON.stringify({ targetKind, targetId, reason, details }) }),
  terms: () => apiFetch<{ agreed: boolean }>('/api/terms'),
  agreeTerms: () => apiFetch<{ agreedAt: string }>('/api/terms', { method: 'POST', body: JSON.stringify({ agree: true }) }),
};

export const profileApi = {
  save: (body: FormData) => apiFetch<Record<string, unknown>>('/api/profile', { method: 'PATCH', body }),
};

export const mailApi = {
  load: () => apiFetch<{ newsletter: boolean; message: boolean; request: boolean; offer: boolean }>('/api/mail/settings'),
  save: (body: { newsletter: boolean; message: boolean; request: boolean; offer: boolean }) => apiFetch<typeof body>('/api/mail/settings', { method: 'POST', body: JSON.stringify(body) }),
};

export type LineStatus = {
  linked: boolean; displayName: string; notifyMessage: boolean; notifyOffer: boolean;
  enabled: boolean; canEnable: boolean; notificationsReady: boolean;
};

export const lineApi = {
  load: () => apiFetch<LineStatus>('/api/line/settings'),
  stopNotices: () => apiFetch<LineStatus>('/api/line/settings', { method: 'POST', body: JSON.stringify({ action: 'preferences', message: false, offer: false }) }),
  privacy: (body: { purpose: 'unlink'; action: 'request' | 'confirm' | 'retry' | 'cancel'; consent?: boolean; confirm?: boolean; code?: string; grant?: string }) =>
    apiFetch<{ sent?: boolean; done?: boolean; pending?: boolean; message?: string; grant?: string; error?: string }>('/api/account/privacy', { method: 'POST', body: JSON.stringify(body) }),
};

export type AdDay = { date: string; views: number; clicks: number };
export type AdCalendarDay = { date: string; remaining: number };
export type AdPlacementInfo = { key: string; name: string; where: string; detail: string; fit: string; slots: number };
export type AdOfferInfo = {
  ready: boolean; eligible: boolean; titleMax: number; descriptionMax: number; maxDays: number; daysAhead: number;
  rank?: string; discountRate?: number;
  placements: AdPlacementInfo[]; calendars: Record<string, AdCalendarDay[]>; slots: AdSlot[];
};
export type AdExtendPreview = {
  id: string; startDate: string; endDate: string; placement: string;
  canExtend: boolean; reason: string; extraDaysMax: number; extraFrom: string;
  days: AdCalendarDay[];
};

export const adOfferApi = {
  info: () => apiFetch<AdOfferInfo>('/api/ads'),
  checkout: (body: FormData) => apiFetch<{ free?: boolean; message?: string; url?: string }>('/api/ads/checkout', { method: 'POST', body }),
  update: (id: string, body: FormData) => apiFetch<{ ok: true }>(`/api/ads/${encodeURIComponent(id)}`, { method: 'POST', body }),
  extendPreview: (id: string) => apiFetch<AdExtendPreview>(`/api/ads/${encodeURIComponent(id)}/extend`),
  extend: (id: string, extraDays: number) => apiFetch<{ free?: boolean; message?: string; url?: string; endDate?: string }>(`/api/ads/${encodeURIComponent(id)}/extend`, { method: 'POST', body: JSON.stringify({ extraDays }) }),
  stats: (id: string) => apiFetch<{ slot: AdSlot; days: AdDay[] }>(`/api/ads/${encodeURIComponent(id)}/stats`),
};

export const inviteApi = {
  load: () => apiFetch<{ code: string; url: string; invitedCount: number; activeCount: number; waitingCount: number }>('/api/invite'),
};

export const adHistoryApi = {
  mine: () => apiFetch<{ ads: AdSlot[] }>('/api/ads/history'),
  withdraw: (id: string) => apiFetch<{ ok: true }>(`/api/ads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/ads/${encodeURIComponent(id)}?remove=1`, { method: 'DELETE' }),
};

export type MemberDraft = { id: string; kind: 'request' | 'ad'; payload: Record<string, unknown>; createdAt: string; updatedAt: string };
export const draftApi = {
  list: (kind?: 'request' | 'ad') => apiFetch<{ drafts: MemberDraft[] }>(`/api/drafts${kind ? `?kind=${kind}` : ''}`),
  save: (body: { id?: string; kind: 'request' | 'ad'; payload: Record<string, unknown> }) => apiFetch<{ draft: MemberDraft }>('/api/drafts', { method: 'POST', body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export const feedbackApi = {
  send: (category: string, body: string) => apiFetch<{ ok: true }>('/api/feedback', { method: 'POST', body: JSON.stringify({ category, body }) }),
};

export type SurveyIntroduction = {
  id: string; memberId: string; displayName: string; company: string; industries: string[]; avatarUrl: string; note: string;
};
export type MatchingSurvey = {
  id: string; title: string; details: string; status: 'new' | 'introduced' | 'closed';
  createdAt: string; industryTags: string[]; introductions: SurveyIntroduction[];
};

export const surveyApi = {
  list: () => apiFetch<{ surveys: MatchingSurvey[] }>('/api/matching-survey'),
  send: (body: { title: string; industryTags: string[]; details: string }) => apiFetch<{ ok: true }>('/api/matching-survey', { method: 'POST', body: JSON.stringify(body) }),
  close: (closeId: string) => apiFetch<{ ok: true }>('/api/matching-survey', { method: 'POST', body: JSON.stringify({ closeId, title: '', industryTags: [], details: '' }) }),
};
