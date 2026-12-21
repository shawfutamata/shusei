import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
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
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getSessionToken();
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers: { accept: 'application/json', ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers } });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || '通信に失敗しました。');
  return data;
}
type LineRegistrationInput = { name: string; email: string; invite?: string; consent: boolean; adult: boolean; lineConsent: boolean; mailConsent: boolean };
export type LineRegistrationDraft = { draftId: string; browserToken: string };
type RegistrationBinding = { appState: string; exchangeProof: string };
async function registrationFetch<T>(body?: unknown) {
  if (!apiBaseUrl) throw new Error('登録先が設定されていません。');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    // 登録には既存会員のCookieやトークンを付けない。
    const response = await fetch(`${apiBaseUrl}/api/mobile/auth/register`, {
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      credentials: 'omit', signal: controller.signal,
    });
    const data = await response.json().catch(() => ({})) as T & { error?: string };
    if (!response.ok) throw new Error(data.error || '新規登録の通信に失敗しました。');
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('通信に時間がかかっています。少し待ってからもう一度お試しください。');
    throw error;
  } finally { clearTimeout(timeout); }
}
export const registrationApi = {
  options: () => registrationFetch<{ google: boolean; line: boolean; email: boolean; linePrefill: boolean }>(),
  requestEmail: (input: { name: string; email: string; invite?: string; consent: boolean; adult: boolean }) => registrationFetch<{ draftId: string }>({ action: 'email-request', ...input }),
  verifyEmail: (email: string, draftId: string, code: string) => registrationFetch<{ token: string; expiresAt: string }>({ action: 'email-verify', email, draftId, code }),
  google: (binding: RegistrationBinding, consent: boolean, adult: boolean, invite?: string) => registrationFetch<{ draft: string }>({ action: 'google', ...binding, consent, adult, invite }),
  requestLine: (input: LineRegistrationInput, previous?: LineRegistrationDraft) => registrationFetch<LineRegistrationDraft>({ action: 'line-request', ...input, ...previous }),
  startLinePrefill: (binding: RegistrationBinding, consent: boolean, adult: boolean, profileConsent: boolean) => registrationFetch<{ start: string }>({ action: 'line-prefill-start', ...binding, consent, adult, profileConsent }),
  exchangeLinePrefill: (code: string, exchangeProof: string) => registrationFetch<{ displayName: string; continuation: string }>({ action: 'line-prefill-exchange', code, exchangeProof }),
  verifyLine: (draft: LineRegistrationDraft, binding: RegistrationBinding, code: string, prefill?: string) => registrationFetch<{ start: string }>({ action: 'line-verify', ...draft, ...binding, code, ...(prefill ? { prefill, finishConfirmed: true } : {}) }),
  startLine: (draft: LineRegistrationDraft, binding: RegistrationBinding, prefill?: string) => registrationFetch<{ start: string }>({ action: 'line-start', ...draft, ...binding, ...(prefill ? { prefill, finishConfirmed: true } : {}) }),
};
export const authApi = {
  requestCode: (email: string) => apiFetch<{ ok: true }>('/api/mobile/auth/request-code', { method: 'POST', body: JSON.stringify({ email }) }),
  verifyCode: (email: string, code: string) => apiFetch<{ token: string; expiresAt: string; user: AppUser }>('/api/mobile/auth/verify-code', { method: 'POST', body: JSON.stringify({ email, code }) }),
  exchangeOAuth: (code: string, state: string) => apiFetch<{ token: string; expiresAt: string; user: AppUser }>('/api/mobile/auth/oauth-exchange', { method: 'POST', body: JSON.stringify({ code, state }) }),
  lineConfig: () => apiFetch<{ login?: boolean; signup?: boolean }>('/api/auth/line/config'),
  session: () => apiFetch<{ user: AppUser; membership: MembershipAccess }>('/api/mobile/auth/session'),
  logout: () => apiFetch<{ ok: true }>('/api/mobile/auth/session', { method: 'DELETE' }),
  deleteAccount: () => apiFetch<{ ok: true }>('/api/mobile/account', { method: 'DELETE' }),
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
  save: (token: string, platform: string) => apiFetch<{ ok: true }>('/api/mobile/push', { method: 'POST', body: JSON.stringify({ token, platform }) }),
  remove: (token: string) => apiFetch<{ ok: true }>('/api/mobile/push', { method: 'DELETE', body: JSON.stringify({ token }) }),
};
export type AppUser = { userId: string; email: string; displayName: string; fullName: string | null };
export type MembershipAccess = { status: 'invited' | 'active' | 'past_due' | 'canceled'; source: 'direct_contract' | 'organization_contract'; currentPeriodEnd: string | null; organizationId: string | null; canUseApp: boolean };

export type BoardRequest = {
  id: string; thumbUrl: string; imageUrl: string; imageUrls: string[]; videoUrl: string;
  category: 'project' | 'collaboration' | 'consultation'; workIntent?: 'offer-work' | 'seek-work';
  title: string; description: string; budgetLabel: string; budgetBand: string; area: string;
  industryTags: string[]; deadline: string; status: string; createdAt: string; myIntroCount: number;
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
  campaignUntil: string; requestsThisMonth: number; requestLimit: number;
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
  requests: { id: string; title: string; category: string; workIntent?: string; deadline: string; budgetBand: string; budgetLabel: string; area: string; industryTags: string[]; thumbUrl: string }[];
};

export type MyRequest = {
  id: string; category: string; workIntent?: string; title: string; description: string; budgetLabel: string;
  budgetBand: string; area: string; industryTags: string[]; deadline: string; status: string; createdAt: string;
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
  load: () => apiFetch<BoardPayload>('/api/board'),
  create: (body: Record<string, unknown> | FormData) => apiFetch<{ id: string; reached: number }>('/api/board', { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
};

export const messageApi = {
  list: () => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages'),
  markRead: (key: string) => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages', { method: 'POST', body: JSON.stringify({ key }) }),
  hide: (key: string) => apiFetch<{ threads: MessageThread[]; unread: number }>('/api/messages', { method: 'DELETE', body: JSON.stringify({ key }) }),
  read: (chatId: string) => apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`),
  send: (chatId: string, body: string) => apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body: JSON.stringify({ body }) }),
  sendForm: (chatId: string, body: FormData) => apiFetch<{ messages: ChatMessage[] }>(`/api/introductions/${encodeURIComponent(chatId)}/messages`, { method: 'POST', body }),
  remove: (id: string) => apiFetch<{ ok: true }>(`/api/messages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export const memberApi = {
  search: (query: { q?: string; industry?: string; prefecture?: string }) => {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.industry && query.industry !== 'all') params.set('industry', query.industry);
    if (query.prefecture && query.prefecture !== 'all') params.set('prefecture', query.prefecture);
    const suffix = params.toString();
    return apiFetch<{ members: MemberCard[] }>(`/api/members${suffix ? `?${suffix}` : ''}`);
  },
  profile: (id: string) => apiFetch<MemberProfile>(`/api/members/${encodeURIComponent(id)}`),
  recommendations: () => apiFetch<{ configured: boolean; members: { id: string; displayName: string; company: string; industries: string[]; matchedIndustry: string; avatarUrl?: string }[] }>('/api/members/recommendations'),
};

export const keywordApi = {
  load: () => apiFetch<{ keywords: RecommendationKeywords }>('/api/recommendation-keywords'),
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

export const adOfferApi = {
  info: () => apiFetch<AdOfferInfo>('/api/ads'),
  checkout: (body: FormData) => apiFetch<{ free?: boolean; message?: string; url?: string }>('/api/ads/checkout', { method: 'POST', body }),
  update: (id: string, body: FormData) => apiFetch<{ ok: true }>(`/api/ads/${encodeURIComponent(id)}`, { method: 'POST', body }),
  stats: (id: string) => apiFetch<{ slot: AdSlot; days: AdDay[] }>(`/api/ads/${encodeURIComponent(id)}/stats`),
};

export const inviteApi = {
  load: () => apiFetch<{ code: string; url: string; invitedCount: number; activeCount: number; waitingCount: number }>('/api/invite'),
};

export const adHistoryApi = {
  mine: () => apiFetch<{ ads: AdSlot[] }>('/api/ads/history'),
  withdraw: (id: string) => apiFetch<{ ok: true }>(`/api/ads/${encodeURIComponent(id)}`, { method: 'DELETE' }),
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
