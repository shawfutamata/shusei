import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';
import { AppColors } from '@/constants/app';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';

const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'home-outline',
  ads: 'megaphone-outline',
  create: 'add-circle-outline',
  messages: 'chatbubble-ellipses-outline',
  profile: 'person-outline',
};

export default function TabsLayout() {
  const { user, membership, loading } = useAuth();
  const { unread } = useBoard();
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><ActivityIndicator color={AppColors.blue} /></View>;
  if (!user || membership?.canUseApp === false) return <Redirect href="/" />;
  return (
    <Tabs screenOptions={({ route }) => ({
      headerShown: false,
      tabBarActiveTintColor: route.name === 'create' ? AppColors.accent : AppColors.blue,
      tabBarInactiveTintColor: '#8C98AA',
      tabBarLabel: ({ color, children }) => <Text style={{ color, fontSize: 10, fontWeight: '700', textAlign: 'center' }}>{children}</Text>,
      tabBarStyle: { height: 84, paddingTop: 6, paddingBottom: 16, borderTopColor: AppColors.line, backgroundColor: '#fff' },
      tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name] ?? 'ellipse-outline'} size={route.name === 'create' ? size + 4 : size} color={color} />,
    })}>
      <Tabs.Screen name="index" options={{ title: 'ホーム' }} />
      <Tabs.Screen name="ads" options={{ title: '広告' }} />
      <Tabs.Screen name="create" options={{ title: '案件を投稿', tabBarAccessibilityLabel: '案件を投稿' }} />
      <Tabs.Screen name="messages" options={{ title: 'メッセージ', tabBarBadge: unread > 0 ? unread : undefined, tabBarBadgeStyle: { backgroundColor: AppColors.accent } }} />
      <Tabs.Screen name="profile" options={{ title: 'マイページ' }} />
    </Tabs>
  );
}
