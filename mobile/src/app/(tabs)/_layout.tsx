import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { AppColors } from '@/constants/app';
import { appTabBarHeight } from '@/constants/tab-bar';
import { useAdSheet } from '@/lib/ad-sheet';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';

function HomeIcon({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5.2v-6.2H10.2V21H5a1 1 0 0 1-1-1z" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
    </Svg>
  );
}

function BannerIcon({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Rect x={2.6} y={4.4} width={18.8} height={11.4} rx={2.2} stroke={color} strokeWidth={1.7} />
      <Path d="M6.4 8.6h7.4M6.4 11.8h4.6M12 15.8v3.8M8.6 19.6h6.8" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function PostIcon() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={3} width={18} height={18} rx={5.4} stroke={AppColors.accent} strokeWidth={1.7} />
      <Path d="M12 8.1v7.8M8.1 12h7.8" stroke={AppColors.accent} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function MessageIcon({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Path d="M20.4 13.2a2.6 2.6 0 0 1-2.6 2.6H9.4L4.9 19.4a.4.4 0 0 1-.65-.32V7.2A2.6 2.6 0 0 1 6.85 4.6h10.95a2.6 2.6 0 0 1 2.6 2.6z" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
      <Path d="M8.6 8.9h7.8M8.6 11.9h5.2" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function PersonIcon({ color }: { color: string }) {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
      <Defs>
        <ClipPath id="nav-person-clip"><Circle cx={12} cy={12} r={9.4} /></ClipPath>
      </Defs>
      <Circle cx={12} cy={12} r={9.4} stroke={color} strokeWidth={1.7} />
      <Circle cx={12} cy={9.3} r={3.2} stroke={color} strokeWidth={1.7} />
      <Rect x={6.6} y={14.7} width={10.8} height={9} rx={3.2} stroke={color} strokeWidth={1.7} clipPath="url(#nav-person-clip)" />
    </Svg>
  );
}

export default function TabsLayout() {
  const { user, membership, loading } = useAuth();
  const { unread, stats } = useBoard();
  const { open: adsOpen, openAdSheet, closeAdSheet } = useAdSheet();
  const insets = useSafeAreaInsets();
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><ActivityIndicator color={AppColors.blue} /></View>;
  if (!user || membership?.canUseApp === false) return <Redirect href="/" />;
  const adsLabel = !stats || stats.campaignPlan ? '広告掲載（無料）' : '広告を掲載';
  const quiet = '#8C98AA';
  const leave = () => { if (adsOpen) closeAdSheet(); };
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: AppColors.blue,
      tabBarInactiveTintColor: quiet,
      tabBarStyle: {
        height: appTabBarHeight(insets.bottom),
        paddingTop: 6,
        paddingBottom: Math.max(insets.bottom, 14),
        borderTopColor: AppColors.line,
        backgroundColor: '#fff',
      },
    }}>
      <Tabs.Screen name="index" listeners={{ tabPress: leave }} options={{
        title: 'ホーム',
        tabBarIcon: ({ color }) => <HomeIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <Text style={{ color: adsOpen ? quiet : color, fontSize: 10, fontWeight: '900' }}>ホーム</Text>,
      }} />
      <Tabs.Screen name="ads" listeners={{ tabPress: (event) => { event.preventDefault(); openAdSheet(); } }} options={{
        title: adsLabel,
        tabBarIcon: () => <BannerIcon color={adsOpen ? AppColors.blue : quiet} />,
        tabBarLabel: () => <Text style={{ color: adsOpen ? AppColors.blue : quiet, fontSize: 9, fontWeight: '900', letterSpacing: -0.4 }}>{adsLabel}</Text>,
      }} />
      <Tabs.Screen name="create" listeners={{ tabPress: leave }} options={{
        title: '案件を投稿',
        tabBarIcon: () => <PostIcon />,
        tabBarLabel: () => <Text style={{ color: AppColors.accent, fontSize: 10, fontWeight: '900' }}>案件を投稿</Text>,
      }} />
      <Tabs.Screen name="messages" listeners={{ tabPress: leave }} options={{
        title: 'メッセージ',
        tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        tabBarBadgeStyle: { backgroundColor: AppColors.accent, fontSize: 10 },
        tabBarIcon: ({ color }) => <MessageIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <Text style={{ color: adsOpen ? quiet : color, fontSize: 10, fontWeight: '900' }}>メッセージ</Text>,
      }} />
      <Tabs.Screen name="profile" listeners={{ tabPress: leave }} options={{
        title: 'マイページ',
        tabBarIcon: ({ color }) => <PersonIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <Text style={{ color: adsOpen ? quiet : color, fontSize: 10, fontWeight: '900' }}>マイページ</Text>,
      }} />
    </Tabs>
  );
}
