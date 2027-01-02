import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { boardApi, keywordApi, messageApi, type AdSlot, type BoardRequest, type MemberStats, type MessageThread, type RecommendationKeywords } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { emptyRecommendationKeywords } from '@/lib/board-view';
import { AppState } from 'react-native';
import { changePreferenceSync, editPreference, loadPreferenceState, type PreferenceState } from '@/lib/request-preference-sync';

type BoardValue = {
  loading: boolean;
  refreshing: boolean;
  messageLoading: boolean;
  messageError: string;
  keywordError: string;
  error: string;
  requests: BoardRequest[];
  stats: MemberStats | null;
  ads: AdSlot[];
  dashboardHref: string;
  threads: MessageThread[];
  unread: number;
  keywords: RecommendationKeywords;
  viewedIds: string[];
  favoriteIds: string[];
  preferences: PreferenceState | null;
  preferenceError: string;
  setPreferenceSync: (enabled: boolean) => Promise<void>;
  refresh: () => Promise<void>;
  refreshIfStale: () => Promise<void>;
  rememberView: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  replaceThreads: (threads: MessageThread[], unread: number) => void;
  replaceKeywords: (keywords: RecommendationKeywords) => void;
};

type Snapshot = {
  owner: string; requests: BoardRequest[]; stats: MemberStats | null; ads: AdSlot[]; dashboardHref: string;
  threads: MessageThread[]; unread: number; keywords: RecommendationKeywords; error: string; messageError: string; keywordError: string;
  boardLoaded: boolean; messagesLoaded: boolean; refreshing: boolean;
};
function emptySnapshot(owner: string): Snapshot {
  return { owner, requests: [], stats: null, ads: [], dashboardHref: '', threads: [], unread: 0,
    keywords: emptyRecommendationKeywords, error: '', messageError: '', keywordError: '', boardLoaded: false, messagesLoaded: false, refreshing: false };
}
const BoardContext = createContext<BoardValue | null>(null);
const refreshInterval = 15000;

export function BoardProvider({ children }: PropsWithChildren) {
  const { user, membership } = useAuth();
  const owner = membership?.canUseApp === true ? user?.userId : undefined;
  // 会員が切り替わった瞬間に前会員のキャッシュと非同期処理を切り離す。
  return <BoardSession key={owner ?? 'signed-out'} owner={owner}>{children}</BoardSession>;
}

function BoardSession({ children, owner }: PropsWithChildren<{ owner?: string }>) {
  const sessionGen = useRef(0);
  const refreshId = useRef(0);
  const messageId = useRef(0);
  const keywordId = useRef(0);
  const lastRefresh = useRef({ owner: '', at: 0 });
  const pendingRefresh = useRef<{ owner: string; promise: Promise<void> } | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [preferenceResult, setPreferenceResult] = useState<{ owner: string; value: PreferenceState | null; error: string } | null>(null);
  const current = snapshot?.owner === owner ? snapshot : null;
  const latestPreferences = useRef<typeof preferenceResult>(null);
  const preferenceQueue = useRef<Promise<void>>(Promise.resolve());
  const preferences = preferenceResult?.owner === owner ? preferenceResult?.value ?? null : null;
  const preferenceError = preferenceResult?.owner === owner ? preferenceResult?.error ?? '' : '';

  const runPreference = useCallback((action: (id: string, current: PreferenceState | null) => Promise<PreferenceState>) => {
    if (!owner) return Promise.resolve();
    const gen = sessionGen.current;
    const next = preferenceQueue.current.then(async () => {
      if (gen !== sessionGen.current) return;
      const current = latestPreferences.current?.owner === owner ? latestPreferences.current.value : null;
      let result: NonNullable<typeof preferenceResult>;
      try { result = { owner, value: await action(owner, current), error: '' }; }
      catch (cause) { result = { owner, value: current, error: cause instanceof Error ? cause.message : '案件の同期を確認できません。' }; }
      if (gen !== sessionGen.current) return;
      latestPreferences.current = result;
      setPreferenceResult(result);
    });
    preferenceQueue.current = next;
    return next;
  }, [owner]);

  // 全画面を1つの失敗に巻き込まない。各APIの正常データを独立して反映し、失敗時は保持する。
  const refresh = useCallback((): Promise<void> => {
    if (!owner) return Promise.resolve();
    const gen = sessionGen.current;
    const request = ++refreshId.current;
    const messages = ++messageId.current;
    const words = ++keywordId.current;
    lastRefresh.current = { owner, at: Date.now() };
    const update = (patch: Partial<Snapshot>, valid: () => boolean) => {
      if (gen !== sessionGen.current || !valid()) return;
      setSnapshot((prev) => gen === sessionGen.current && valid() ? { ...(prev?.owner === owner ? prev : emptySnapshot(owner)), ...patch } : prev);
    };
    const validBoard = () => request === refreshId.current;
    const validMessages = () => messages === messageId.current;
    const validKeywords = () => words === keywordId.current;
    update({ refreshing: true }, validBoard);
    void runPreference(loadPreferenceState); // 履歴同期で掲示板の描画を止めない。
    const promise = Promise.all([
      boardApi.load().then((board) => update({ requests: board.requests, stats: board.stats, ads: board.ads ?? [], dashboardHref: board.dashboardHref ?? '', error: '', boardLoaded: true }, validBoard))
        .catch((cause) => update({ error: cause instanceof Error ? cause.message : '案件を読み込めませんでした。', boardLoaded: true }, validBoard)),
      messageApi.list().then((result) => update({ threads: result.threads, unread: result.unread, messageError: '', messagesLoaded: true }, validMessages))
        .catch((cause) => update({ messageError: cause instanceof Error ? cause.message : 'メッセージを読み込めませんでした。', messagesLoaded: true }, validMessages)),
      keywordApi.load().then((result) => update({ keywords: result.keywords, keywordError: '' }, validKeywords))
        .catch((cause) => update({ keywordError: cause instanceof Error ? cause.message : 'おすすめキーワードを読み込めませんでした。' }, validKeywords)),
    ]).then(() => { update({ refreshing: false }, validBoard); if (pendingRefresh.current?.promise === promise) pendingRefresh.current = null; });
    pendingRefresh.current = { owner, promise };
    return promise;
  }, [owner, runPreference]);

  const refreshIfStale = useCallback(() => {
    if (!owner) return Promise.resolve();
    if (pendingRefresh.current?.owner === owner) return pendingRefresh.current.promise;
    if (lastRefresh.current.owner === owner && Date.now() - lastRefresh.current.at < refreshInterval) return Promise.resolve();
    return refresh();
  }, [owner, refresh]);

  useEffect(() => {
    sessionGen.current += 1;
    preferenceQueue.current = Promise.resolve();
    latestPreferences.current = null;
    pendingRefresh.current = null;
    lastRefresh.current = { owner: '', at: 0 };
    if (!owner) return;
    const timer = setTimeout(() => { void refreshIfStale(); }, 0);
    return () => { clearTimeout(timer); sessionGen.current += 1; };
  }, [owner, refreshIfStale]);

  useEffect(() => {
    if (!owner) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    // 起動したままの端末でも未読を取りこぼさない。バックグラウンド中は取得しない。
    const timer = setInterval(() => { if (AppState.currentState === 'active') void refreshIfStale(); }, 60000);
    return () => { listener.remove(); clearInterval(timer); };
  }, [owner, refresh, refreshIfStale]);

  const rememberView = useCallback((id: string) => runPreference(async (ownerId, current) =>
    editPreference(ownerId, current ?? await loadPreferenceState(ownerId), { action: 'view', requestId: id })), [runPreference]);
  const toggleFavorite = useCallback((id: string) => runPreference(async (ownerId, current) => {
    const prefs = current ?? await loadPreferenceState(ownerId);
    return editPreference(ownerId, prefs, { action: 'favorite', requestId: id, saved: !prefs.favoriteIds.includes(id) });
  }), [runPreference]);
  const setPreferenceSync = useCallback((enabled: boolean) => runPreference(async (ownerId, current) =>
    changePreferenceSync(ownerId, current ?? await loadPreferenceState(ownerId), enabled)), [runPreference]);

  const value = useMemo<BoardValue>(() => ({
    loading: !!owner && !current?.boardLoaded, refreshing: !!current?.refreshing, messageLoading: !!owner && !current?.messagesLoaded,
    error: current?.error ?? '', messageError: current?.messageError ?? '', keywordError: current?.keywordError ?? '',
    requests: current?.requests ?? [], stats: current?.stats ?? null, ads: current?.ads ?? [], dashboardHref: current?.dashboardHref ?? '',
    threads: current?.threads ?? [], unread: current?.unread ?? 0, keywords: current?.keywords ?? emptyRecommendationKeywords,
    viewedIds: preferences?.viewedIds ?? [], favoriteIds: preferences?.favoriteIds ?? [], preferences, preferenceError, setPreferenceSync, refresh, refreshIfStale, rememberView, toggleFavorite,
    replaceThreads: (next, nextUnread) => { ++messageId.current; setSnapshot((prev) => prev && prev.owner === owner ? { ...prev, threads: next, unread: nextUnread, messageError: '', messagesLoaded: true } : prev); },
    replaceKeywords: (keywords) => { ++keywordId.current; setSnapshot((prev) => prev && prev.owner === owner ? { ...prev, keywords, keywordError: '' } : prev); },
  }), [current, owner, preferences, preferenceError, refresh, refreshIfStale, rememberView, setPreferenceSync, toggleFavorite]);
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error('BoardProvider is missing');
  return value;
}
