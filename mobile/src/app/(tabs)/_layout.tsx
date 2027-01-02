import { Tabs, useSegments } from 'expo-router';
import { SocialActionMenu } from '@/components/social-action-menu';
import { ActivityIndicator, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { AppColors } from '@/constants/app';
import {
  appTabBarHeight,
  compactIosTabBar,
  tabBarBottomPadding,
  tabBarIconSize,
} from '@/constants/tab-bar';
import { useAdSheet } from '@/lib/ad-sheet';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';

function HomeIcon({ color }: { color: string }) {
  return (
    <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
      <Path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5.2v-6.2H10.2V21H5a1 1 0 0 1-1-1z" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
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

function BookIcon({color}:{color:string}) {
  return <Svg width={tabBarIconSize} height={tabBarIconSize} viewBox="0 0 24 24" fill="none">
    <Path d="M12 6.8C9.5 4.8 6.5 4.1 3 5.2v14c3.5-1.1 6.5-.4 9 1.6 2.5-2 5.5-2.7 9-1.6v-14c-3.5-1.1-6.5-.4-9 1.6v14" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"/>
    <Path d="M6 8.6c1.3-.2 2.4.1 3.7.7M6 12c1.3-.2 2.4.1 3.7.7M14.3 9.3c1.3-.6 2.4-.9 3.7-.7M14.3 12.7c1.3-.6 2.4-.9 3.7-.7" stroke={color} strokeWidth={1.7} strokeLinecap="round"/>
  </Svg>
}

export default function TabsLayout() {
  const { user, membership, loading } = useAuth();
  const { unread } = useBoard();
  const { open: adsOpen, closeAdSheet } = useAdSheet();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const segments = useSegments();
  // ログアウト時の画面遷移はルート側で行う。ここで Redirect するとタブ内の遷移とぶつかる。
  if (loading || !user || membership?.canUseApp === false) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><ActivityIndicator color={AppColors.blue} /></View>;
  const quiet = '#fff';
  const vertical=compactIosTabBar?3:8;
  const bottomPadding=tabBarBottomPadding(insets.bottom);
  const leave = () => { if (adsOpen) closeAdSheet(); };
  return (
    <View style={{flex:1}}>
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: AppColors.blue,
      tabBarInactiveTintColor: quiet,
      tabBarShowLabel: false,
      tabBarActiveBackgroundColor:'#fff',
      tabBarInactiveBackgroundColor:'transparent',
      tabBarBackground:()=> <View pointerEvents="none" style={[styles.pill,{top:vertical-2,bottom:bottomPadding+vertical-2}]} />,
      tabBarItemStyle:{marginHorizontal:2},
      tabBarButton:props=><Pressable onPress={props.onPress} onLongPress={props.onLongPress} testID={props.testID}
        accessibilityRole={Platform.OS==='ios'?'button':'tab'} accessibilityLabel={props['aria-label']}
        accessibilityState={{selected:!!props['aria-selected']}}
        style={[props.style,styles.tabButton]}>{props.children}</Pressable>,
      tabBarStyle: {
        height: appTabBarHeight(insets.bottom, fontScale),
        paddingTop: vertical,
        paddingBottom: bottomPadding+vertical,
        paddingHorizontal:24,
        borderTopWidth:0,
        backgroundColor:'transparent',
        elevation:0,
        shadowOpacity:0,
      },
    }}>
      <Tabs.Screen name="index" listeners={{ tabPress: leave }} options={{
        title: 'ホーム',
        tabBarIcon: ({ color }) => <HomeIcon color={String(color)} />,
        tabBarAccessibilityLabel:'ホーム',
      }} />
      <Tabs.Screen name="ads" options={{ href: null }} />
      <Tabs.Screen name="feed" listeners={{ tabPress: leave }} options={{
        title: 'ブログ',
        tabBarIcon: ({ color }) => <BookIcon color={String(color)} />,
        tabBarAccessibilityLabel:'ブログ',
      }} />
      <Tabs.Screen name="create" options={{ href: null }} />
      <Tabs.Screen name="messages" listeners={{ tabPress: leave }} options={{
        title: 'メッセージ',
        tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        tabBarBadgeStyle: { backgroundColor:'#d73745',color:'#fff',fontSize:10 },
        tabBarIcon: ({ color }) => <MessageIcon color={String(color)} />,
        tabBarAccessibilityLabel:unread>0?`メッセージ 未読${unread}件`:'メッセージ',
      }} />
      <Tabs.Screen name="profile" listeners={{ tabPress: leave }} options={{
        title: 'プロフィール',
        tabBarIcon: ({ color }) => <PersonIcon color={String(color)} />,
        tabBarAccessibilityLabel:'プロフィール',
      }} />
    </Tabs>
    {!adsOpen && !segments.includes('create') && <SocialActionMenu bottom={appTabBarHeight(insets.bottom, fontScale)+12} />}
    </View>
  );
}

const styles=StyleSheet.create({pill:{position:'absolute',left:20,right:20,borderRadius:999,backgroundColor:'rgba(91,111,132,0.90)',borderWidth:1,borderColor:'#ffffff33',shadowColor:'#13233f',shadowOpacity:.16,shadowRadius:10,shadowOffset:{width:0,height:4},elevation:4},tabButton:{borderRadius:999,alignItems:'center',justifyContent:'center',padding:0,overflow:'hidden'}});
