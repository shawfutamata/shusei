import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { boardApi, keywordApi, messageApi, type AdSlot, type AppUser, type BoardRequest, type MemberStats, type MessageThread, type RecommendationKeywords } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { emptyRecommendationKeywords } from '@/lib/board-view';
import { AppState } from 'react-native';
import { changePreferenceSync, editPreference, loadPreferenceState, type PreferenceState } from '@/lib/request-preference-sync';

type BoardValue = {
  loading: boolean;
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
  rememberView: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  replaceThreads: (threads: MessageThread[], unread: number) => void;
  replaceKeywords: (keywords: RecommendationKeywords) => void;
};

const BoardContext = createContext<BoardValue | null>(null);

export function BoardProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<{
    session: AppUser; requests: BoardRequest[]; stats: MemberStats | null; ads: AdSlot[];
    dashboardHref: string; threads: MessageThread[]; unread: number; keywords: RecommendationKeywords;
  } | null>(null);
  const [boardError, setBoardError] = useState<{ session: AppUser; message: string } | null>(null);
  const owner = user?.userId;
  const activeSession = useRef(user);
  useLayoutEffect(() => {
    activeSession.current = user;
    return () => { activeSession.current = null; };
  }, [user]);

  // 前のログインの表示を新しい会員に引き継がない。同じ会員で入り直した場合も取り直す。
  const current = snapshot?.session === user ? snapshot : null;
  const error = boardError?.session === user ? boardError.message : '';
  const [preferenceResult, setPreferenceResult] = useState<{ session: AppUser; value: PreferenceState | null; error: string } | null>(null);
  const latestPreferences = useRef<typeof preferenceResult>(null);
  const preferenceQueue = useRef<Promise<void>>(Promise.resolve());
  const preferences = preferenceResult?.session === user ? preferenceResult.value : null;
  const preferenceError = preferenceResult?.session === user ? preferenceResult.error : '';

  const runPreference = useCallback((action: (id: string, current: PreferenceState | null) => Promise<PreferenceState>) => {
    if (!owner || !user) return Promise.resolve();
    const next = preferenceQueue.current.then(async () => {
      if (activeSession.current !== user) return;
      const current = latestPreferences.current?.session === user ? latestPreferences.current.value : null;
      let result: NonNullable<typeof preferenceResult>;
      try { result = { session: user, value: await action(owner, current), error: '' }; }
      catch (cause) { result = { session: user, value: current, error: cause instanceof Error ? cause.message : '案件の同期を確認できません。' }; }
      if (activeSession.current !== user) return;
      latestPreferences.current = result;
      setPreferenceResult(result);
    });
    preferenceQueue.current = next;
    return next;
  }, [owner, user]);

  const refresh = useCallback(async () => {
    if (!user || activeSession.current !== user) return;
    try {
      const [board, messages, words] = await Promise.all([
        boardApi.load(),
        messageApi.list().catch(() => ({ threads: [] as MessageThread[], unread: 0 })),
        keywordApi.load().catch(() => ({ keywords: emptyRecommendationKeywords })),
        runPreference(loadPreferenceState),
      ]);
      if (activeSession.current !== user) return;
      setSnapshot({
        session: user, requests: board.requests, stats: board.stats, ads: board.ads ?? [],
        dashboardHref: board.dashboardHref ?? '', threads: messages.threads, unread: messages.unread,
        keywords: words.keywords ?? emptyRecommendationKeywords,
      });
      setBoardError(null);
    } catch (cause) {
      if (activeSession.current === user) setBoardError({ session: user, message: cause instanceof Error ? cause.message : '通信に失敗しました。' });
    }
  }, [runPreference, user]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh, user]);

  useEffect(() => {
    if (!owner) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void runPreference(loadPreferenceState);
    });
    return () => listener.remove();
  }, [owner, runPreference]);

  const rememberView = useCallback((id: string) => runPreference(async (ownerId, current) =>
    editPreference(ownerId, current ?? await loadPreferenceState(ownerId), { action: 'view', requestId: id })), [runPreference]);

  const toggleFavorite = useCallback((id: string) => runPreference(async (ownerId, current) => {
    const prefs = current ?? await loadPreferenceState(ownerId);
    return editPreference(ownerId, prefs, { action: 'favorite', requestId: id, saved: !prefs.favoriteIds.includes(id) });
  }), [runPreference]);

  const setPreferenceSync = useCallback((enabled: boolean) => runPreference(async (ownerId, current) =>
    changePreferenceSync(ownerId, current ?? await loadPreferenceState(ownerId), enabled)), [runPreference]);

  const value = useMemo<BoardValue>(() => ({
    loading: !!user && !current && !error, error,
    requests: current?.requests ?? [], stats: current?.stats ?? null, ads: current?.ads ?? [],
    dashboardHref: current?.dashboardHref ?? '', threads: current?.threads ?? [], unread: current?.unread ?? 0,
    keywords: current?.keywords ?? emptyRecommendationKeywords,
    viewedIds: preferences?.viewedIds ?? [], favoriteIds: preferences?.favoriteIds ?? [],
    preferences, preferenceError, setPreferenceSync, refresh, rememberView, toggleFavorite,
    replaceThreads: (threads, unread) => {
      if (user && activeSession.current === user) setSnapshot((prev) => prev?.session === user ? { ...prev, threads, unread } : prev);
    },
    replaceKeywords: (keywords) => {
      if (user && activeSession.current === user) setSnapshot((prev) => prev?.session === user ? { ...prev, keywords } : prev);
    },
  }), [current, error, preferences, preferenceError, refresh, rememberView, setPreferenceSync, toggleFavorite, user]);

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error('BoardProvider is missing');
  return value;
}
