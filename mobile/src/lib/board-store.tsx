import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { boardApi, keywordApi, messageApi, type AdSlot, type BoardRequest, type MemberStats, type MessageThread, type RecommendationKeywords } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { emptyRecommendationKeywords } from '@/lib/board-view';
import { getRequestPreferences, recordViewedRequest, toggleFavoriteRequest } from '@/lib/request-preferences';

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
  refresh: () => Promise<void>;
  rememberView: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  replaceThreads: (threads: MessageThread[], unread: number) => void;
  replaceKeywords: (keywords: RecommendationKeywords) => void;
};

const BoardContext = createContext<BoardValue | null>(null);

export function BoardProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requests, setRequests] = useState<BoardRequest[]>([]);
  const [stats, setStats] = useState<MemberStats | null>(null);
  const [ads, setAds] = useState<AdSlot[]>([]);
  const [dashboardHref, setDashboardHref] = useState('');
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [unread, setUnread] = useState(0);
  const [keywords, setKeywords] = useState<RecommendationKeywords>(emptyRecommendationKeywords);
  const [viewedIds, setViewedIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [board, messages, words, preferences] = await Promise.all([
        boardApi.load(),
        messageApi.list().catch(() => ({ threads: [] as MessageThread[], unread: 0 })),
        keywordApi.load().catch(() => ({ keywords: emptyRecommendationKeywords })),
        getRequestPreferences(user.userId),
      ]);
      setRequests(board.requests);
      setStats(board.stats);
      setAds(board.ads ?? []);
      setDashboardHref(board.dashboardHref ?? '');
      setThreads(messages.threads);
      setUnread(messages.unread);
      setKeywords(words.keywords ?? emptyRecommendationKeywords);
      setViewedIds(preferences.viewedIds);
      setFavoriteIds(preferences.favoriteIds);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '通信に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh, user]);

  const rememberView = useCallback(async (id: string) => {
    if (!user) return;
    setViewedIds(await recordViewedRequest(user.userId, id));
  }, [user]);

  const toggleFavorite = useCallback(async (id: string) => {
    if (!user) return;
    setFavoriteIds(await toggleFavoriteRequest(user.userId, id));
  }, [user]);

  const value = useMemo<BoardValue>(() => {
    if (!user) {
      return {
        loading: false, error: '', requests: [], stats: null, ads: [], dashboardHref: '', threads: [], unread: 0,
        keywords: emptyRecommendationKeywords, viewedIds: [], favoriteIds: [], refresh, rememberView, toggleFavorite,
        replaceThreads: () => undefined, replaceKeywords: () => undefined,
      };
    }
    return {
      loading, error, requests, stats, ads, dashboardHref, threads, unread, keywords, viewedIds, favoriteIds, refresh, rememberView, toggleFavorite,
      replaceThreads: (next, nextUnread) => { setThreads(next); setUnread(nextUnread); },
      replaceKeywords: setKeywords,
    };
  }, [ads, dashboardHref, error, favoriteIds, keywords, loading, refresh, rememberView, requests, stats, threads, toggleFavorite, unread, user, viewedIds]);

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error('BoardProvider is missing');
  return value;
}
