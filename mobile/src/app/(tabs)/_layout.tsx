import { Tabs, useSegments } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SocialActionMenu } from '@/components/social-action-menu';
import { ActivityIndicator, type ColorValue, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { AppColors } from '@/constants/app';
import {
  appTabBarHeight,
  compactIosTabBar,
  tabBarBottomPadding,
  tabBarIconSize,
  tabBarLabelLineHeight,
} from '@/constants/tab-bar';
import { useAdSheet } from '@/lib/ad-sheet';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { mobileAdIntakeAllowed } from '@/lib/mobile-ad-intake';

function HomeIcon({ color }: { color: string }) {
  return (
    <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
      <Path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5.2v-6.2H10.2V21H5a1 1 0 0 1-1-1z" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
    </Svg>
  );
}

function BannerIcon({ color }: { color: string }) {
  return (
    <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
      <Rect x={2.6} y={4.4} width={18.8} height={11.4} rx={2.2} stroke={color} strokeWidth={1.7} />
      <Path d="M6.4 8.6h7.4M6.4 11.8h4.6M12 15.8v3.8M8.6 19.6h6.8" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function MessageIcon({ color }: { color: string }) {
  return (
    <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
      <Path d="M20.4 13.2a2.6 2.6 0 0 1-2.6 2.6H9.4L4.9 19.4a.4.4 0 0 1-.65-.32V7.2A2.6 2.6 0 0 1 6.85 4.6h10.95a2.6 2.6 0 0 1 2.6 2.6z" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
      <Path d="M8.6 8.9h7.8M8.6 11.9h5.2" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    </Svg>
  );
}

function PersonIcon({ color }: { color: string }) {
  return (
    <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
      <Defs>
        <ClipPath id="nav-person-clip"><Circle cx={12} cy={12} r={9.4} /></ClipPath>
      </Defs>
      <Circle cx={12} cy={12} r={9.4} stroke={color} strokeWidth={1.7} />
      <Circle cx={12} cy={9.3} r={3.2} stroke={color} strokeWidth={1.7} />
      <Rect x={6.6} y={14.7} width={10.8} height={9} rx={3.2} stroke={color} strokeWidth={1.7} clipPath="url(#nav-person-clip)" />
    </Svg>
  );
}

function TabLabel({ children, color, ads = false }: { children: string; color: ColorValue; ads?: boolean }) {
  return (
    <Text
      numberOfLines={compactIosTabBar ? 1 : undefined}
      adjustsFontSizeToFit={compactIosTabBar}
      minimumFontScale={compactIosTabBar ? 0.8 : undefined}
      style={{
        color,
        fontSize: compactIosTabBar ? (ads ? 10 : 11) : (ads ? 9 : 10),
        fontWeight: '900',
        lineHeight: compactIosTabBar ? tabBarLabelLineHeight : undefined,
        letterSpacing: ads ? -0.4 : undefined,
        marginHorizontal: compactIosTabBar && ads ? -4 : undefined,
      }}
    >
      {children}
    </Text>
  );
}

export default function TabsLayout() {
  const { user, membership, loading } = useAuth();
  const { unread, stats } = useBoard();
  const { open: adsOpen, openAdSheet, closeAdSheet } = useAdSheet();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const segments = useSegments();
  // ログアウト時の画面遷移はルート側で行う。ここで Redirect するとタブ内の遷移とぶつかる。
  if (loading || !user || membership?.canUseApp === false) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><ActivityIndicator color={AppColors.blue} /></View>;
  const adsLabel = mobileAdIntakeAllowed(stats) ? '広告を掲載' : '広告の管理';
  const quiet = '#8C98AA';
  const leave = () => { if (adsOpen) closeAdSheet(); };
  return (
    <View style={{flex:1}}>
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: AppColors.blue,
      tabBarInactiveTintColor: quiet,
      tabBarIconStyle: compactIosTabBar ? { height: tabBarIconSize, marginBottom: 2 } : undefined,
      tabBarStyle: {
        height: appTabBarHeight(insets.bottom, fontScale),
        paddingTop: compactIosTabBar ? 0 : 6,
        paddingBottom: tabBarBottomPadding(insets.bottom),
        borderTopColor: AppColors.line,
        backgroundColor: '#fff',
      },
    }}>
      <Tabs.Screen name="index" listeners={{ tabPress: leave }} options={{
        title: 'ホーム',
        tabBarIcon: ({ color }) => <HomeIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <TabLabel color={adsOpen ? quiet : color}>ホーム</TabLabel>,
      }} />
      <Tabs.Screen name="ads" listeners={{ tabPress: (event) => { event.preventDefault(); openAdSheet(); } }} options={{
        title: adsLabel,
        tabBarItemStyle: compactIosTabBar ? { flex: 1.15 } : undefined,
        tabBarIcon: () => <BannerIcon color={adsOpen ? AppColors.blue : quiet} />,
        tabBarLabel: () => <TabLabel color={adsOpen ? AppColors.blue : quiet} ads>{adsLabel}</TabLabel>,
      }} />
      <Tabs.Screen name="feed" listeners={{ tabPress: leave }} options={{
        title: 'フィード',
        tabBarIcon: ({ color }) => <Ionicons name="newspaper-outline" size={tabBarIconSize} color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <TabLabel color={adsOpen ? quiet : color}>フィード</TabLabel>,
      }} />
      <Tabs.Screen name="create" options={{ href: null }} />
      <Tabs.Screen name="messages" listeners={{ tabPress: leave }} options={{
        title: 'メッセージ',
        tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        tabBarBadgeStyle: { backgroundColor: AppColors.blue, fontSize: 10 },
        tabBarIcon: ({ color }) => <MessageIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <TabLabel color={adsOpen ? quiet : color}>メッセージ</TabLabel>,
      }} />
      <Tabs.Screen name="profile" listeners={{ tabPress: leave }} options={{
        title: 'マイページ',
        tabBarIcon: ({ color }) => <PersonIcon color={adsOpen ? quiet : String(color)} />,
        tabBarLabel: ({ color }) => <TabLabel color={adsOpen ? quiet : color}>マイページ</TabLabel>,
      }} />
    </Tabs>
    {!adsOpen && !segments.includes('create') && <SocialActionMenu bottom={appTabBarHeight(insets.bottom, fontScale)+12} />}
    </View>
  );
}
