import * as Notifications from 'expo-notifications';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AdSheetProvider } from '@/lib/ad-sheet';
import { BoardProvider } from '@/lib/board-store';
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
  const { user, loading } = useAuth();
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);

  useEffect(() => {
    function capture(response: Notifications.NotificationResponse | null) {
      const requestId = response?.notification.request.content.data?.requestId;
      if (typeof requestId === 'string' && requestId) setPendingRequestId(requestId);
    }
    Notifications.getLastNotificationResponseAsync().then(capture).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(capture);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (loading || !user || !pendingRequestId) return;
    const requestId = pendingRequestId;
    router.push({ pathname: '/request/[id]', params: { id: requestId } });
    const timeout = setTimeout(() => setPendingRequestId((current) => current === requestId ? null : current), 0);
    return () => clearTimeout(timeout);
  }, [loading, pendingRequestId, user]);

  return null;
}
