import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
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
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F6F8FC' } }}>
            <Stack.Screen name="index" options={{ contentStyle: { backgroundColor: '#FFFFFF' } }} />
            <Stack.Screen name="auth" options={{ contentStyle: { backgroundColor: '#FFFFFF' } }} />
            <Stack.Screen name="(tabs)" />
          </Stack>
        </AdSheetProvider>
      </BoardProvider>
    </AuthProvider>
  );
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
