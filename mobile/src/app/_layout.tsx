import * as Notifications from 'expo-notifications';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AdSheetProvider } from '@/lib/ad-sheet';
import { BoardProvider, useBoard } from '@/lib/board-store';
import { AuthProvider, useAuth } from '@/lib/auth';

export default function RootLayout() {
  return (
    <AuthProvider>
      <BoardProvider>
        <AdSheetProvider>
          <StatusBar style="dark" />
          <NotificationRouter />
          <SessionGuard />
          <AppStack />
        </AdSheetProvider>
      </BoardProvider>
    </AuthProvider>
  );
}

function AppStack() {
  const { user, membership, loading } = useAuth();
  // ログアウト直後は子画面の Redirect ではなく、ルートで保護画面を履歴から外す。
  const canUseApp = loading || (!!user && membership?.canUseApp !== false);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F6F8FC' } }}>
      <Stack.Screen name="index" options={{ contentStyle: { backgroundColor: '#FFFFFF' } }} />
      <Stack.Screen name="auth" options={{ contentStyle: { backgroundColor: '#FFFFFF' } }} />
      <Stack.Protected guard={canUseApp}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="profile-design" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="social-detail" />
        <Stack.Screen name="social-edit" />
        <Stack.Screen name="social-features" />
      </Stack.Protected>
    </Stack>
  );
}

function SessionGuard() {
  const { user, loading } = useAuth();
  const segments = useSegments();
  const root = segments[0];
  useEffect(() => {
    if (loading || user) return;
    if (!root || root === 'auth') return;
    router.replace('/');
  }, [loading, root, user]);
  return null;
}

function NotificationRouter() {
  const { user, membership, loading } = useAuth();
  const { refresh } = useBoard();
  const [pending, setPending] = useState<{ key: string; requestId?: string; followNotice?:boolean } | null>(null);
  const lastHandled = useRef('');
  const lastCaptured = useRef('');
  useEffect(() => {
    let active = true;
    function capture(response: Notifications.NotificationResponse | null) {
      if (!active || !response) return;
      const request = response.notification.request;
      const requestId = request.content.data?.requestId;
      const key = request.identifier || (typeof requestId === 'string' ? requestId : '') || 'generic-notification';
      if (lastCaptured.current === key) return;
      lastCaptured.current = key;
      setPending({ key, followNotice:request.content.data?.kind==='follow-notice', requestId: typeof requestId === 'string' && requestId ? requestId : undefined });
      // 履歴に残った通知を普通のアプリ起動の度に再処理しない。
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    }
    Notifications.getLastNotificationResponseAsync().then(capture).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(capture);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (loading || !user || membership?.canUseApp !== true || !pending || lastHandled.current === pending.key) return;
    lastHandled.current = pending.key;
    setPending(null);
    // 現行通知は個人情報保護のためIDを含まない。ホームのリフレッシュだけ行う。
    void refresh();
    if(pending.followNotice)router.push('/notifications');
    else if (pending.requestId) router.push({ pathname: '/request/[id]', params: { id: pending.requestId } });
  }, [loading, membership?.canUseApp, pending, refresh, user]);

  return null;
}
