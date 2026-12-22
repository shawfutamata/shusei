import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { boardApi, keywordApi, messageApi, type AdSlot, type BoardRequest, type MemberStats, type MessageThread, type RecommendationKeywords } from '@/lib/api';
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
  const owner = user?.userId;
  const sessionGen = useRef(0);
  const [snapshot, setSnapshot] = useState<{
    owner: string; requests: BoardRequest[]; stats: MemberStats | null; ads: AdSlot[];
    dashboardHref: string; threads: MessageThread[]; unread: number; keywords: RecommendationKeywords; error: string;
  } | null>(null);
  const [preferenceResult, setPreferenceResult] = useState<{ owner: string; value: PreferenceState | null; error: string } | null>(null);
  const current = snapshot?.owner === owner ? snapshot : null;
  const latestPreferences = useRef<typeof preferenceResult>(null);
  const preferenceQueue = useRef<Promise<void>>(Promise.resolve());
  const preferences = preferenceResult?.owner === owner ? preferenceResult?.value ?? null : null;
  const preferenceError = preferenceResult?.owner === owner ? preferenceResult?.error ?? '' : '';

  const runPreference = useCallback((action: (id: string, current: PreferenceState | null) => Promise<PreferenceState>) => {
    if (!owner) return Promise.resolve();
    const next = preferenceQueue.current.then(async () => {
      const current = latestPreferences.current?.owner === owner ? latestPreferences.current.value : null;
      let result: NonNullable<typeof preferenceResult>;
      try { result = { owner, value: await action(owner, current), error: '' }; }
      catch (cause) { result = { owner, value: current, error: cause instanceof Error ? cause.message : '案件の同期を確認できません。' }; }
      latestPreferences.current = result;
      setPreferenceResult(result);
    });
    preferenceQueue.current = next;
    return next;
  }, [owner]);

  const refresh = useCallback(async () => {
    if (!user) return;
    const gen = sessionGen.current;
    try {
      const [board, messages, words] = await Promise.all([
        boardApi.load(),
        messageApi.list().catch(() => ({ threads: [] as MessageThread[], unread: 0 })),
        keywordApi.load().catch(() => ({ keywords: emptyRecommendationKeywords })),
        runPreference(loadPreferenceState),
      ]);
      if (gen !== sessionGen.current || !owner) return;
      setSnapshot({
        owner, requests: board.requests, stats: board.stats, ads: board.ads ?? [],
        dashboardHref: board.dashboardHref ?? '', threads: messages.threads, unread: messages.unread,
        keywords: words.keywords ?? emptyRecommendationKeywords, error: '',
      });
    } catch (cause) {
      if (gen !== sessionGen.current || !owner) return;
      setSnapshot((prev) => prev?.owner === owner
        ? { ...prev, error: cause instanceof Error ? cause.message : '通信に失敗しました。' }
        : {
          owner, requests: [], stats: null, ads: [], dashboardHref: '', threads: [], unread: 0,
          keywords: emptyRecommendationKeywords, error: cause instanceof Error ? cause.message : '通信に失敗しました。',
        });
    }
  }, [owner, runPreference, user]);

  useEffect(() => {
    sessionGen.current += 1;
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

  const value = useMemo<BoardValue>(() => {
    if (!user) {
      return {
        loading: false, error: '', requests: [], stats: null, ads: [], dashboardHref: '', threads: [], unread: 0,
        keywords: emptyRecommendationKeywords, viewedIds: [], favoriteIds: [], preferences: null, preferenceError: '', setPreferenceSync, refresh, rememberView, toggleFavorite,
        replaceThreads: () => undefined, replaceKeywords: () => undefined,
      };
    }
    return {
      loading: !current, error: current?.error ?? '', requests: current?.requests ?? [], stats: current?.stats ?? null,
      ads: current?.ads ?? [], dashboardHref: current?.dashboardHref ?? '', threads: current?.threads ?? [], unread: current?.unread ?? 0,
      keywords: current?.keywords ?? emptyRecommendationKeywords, viewedIds: preferences?.viewedIds ?? [], favoriteIds: preferences?.favoriteIds ?? [],
      preferences, preferenceError, setPreferenceSync, refresh, rememberView, toggleFavorite,
      replaceThreads: (next, nextUnread) => { setSnapshot((prev) => prev && prev.owner === owner ? { ...prev, threads: next, unread: nextUnread } : prev); },
      replaceKeywords: (keywords) => { setSnapshot((prev) => prev && prev.owner === owner ? { ...prev, keywords } : prev); },
    };
  }, [current, owner, preferences, preferenceError, refresh, rememberView, setPreferenceSync, toggleFavorite, user]);

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error('BoardProvider is missing');
  return value;
}
