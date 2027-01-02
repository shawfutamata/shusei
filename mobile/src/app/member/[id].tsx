import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import Svg,{Path} from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Screen } from '@/components/chrome';
import { ProfileBackground } from '@/components/profile-background';
import { themeColor } from '@/constants/profile-design';
import { Avatar } from '@/components/chrome';
import { SocialList, ProfileListThumb } from '@/components/social-feed';
import { socialApi } from '@/lib/social';
import { AppColors } from '@/constants/app';
import { memberApi, safetyApi, type MemberProfile } from '@/lib/api';
import { MemberReportSheet } from '@/components/member-report-sheet';
import { HomeRequestCard } from '@/components/cards';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { contractedMembershipLabel } from '@/lib/membership-plan';
import { budgetText, workIntentLabel } from '@/lib/board-view';
import { useAdSheet } from '@/lib/ad-sheet';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
import { appTabBarHeight,tabBarBottomPadding,tabBarIconSize } from '@/constants/tab-bar';
import * as WebBrowser from 'expo-web-browser';

export default function MemberScreen({selfTab=false}:{selfTab?:boolean}={}) {
  const { id: memberId, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user } = useAuth();
  const {stats}=useBoard();
  const id=selfTab?(stats?.memberId||user?.userId||''):memberId;
  return <MemberProfileContent key={id||'loading'} id={id} initialTab={initialTab} selfTab={selfTab}/>;
}
function MemberProfileContent({id,initialTab,selfTab}:{id:string;initialTab?:string;selfTab:boolean}){
  const {fontScale}=useWindowDimensions();
  const {user}=useAuth();const board=useBoard();const {stats}=board;const {openAdSheet}=useAdSheet();
  const insets=useSafeAreaInsets();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [error, setError] = useState('');
  const [more,setMore]=useState(false);
  const [reporting, setReporting] = useState(false);
  const [favoritesOpen,setFavoritesOpen]=useState(false);
  const favorites=board.favoriteIds.map(id=>board.requests.find(r=>r.id===id)).filter(r=>r!=null);
  const openDashboard=()=>{const href=board.dashboardHref;if(!href)return;const url=href.startsWith('http')?href:`${apiBaseUrl||serviceUrl}${href}`;Linking.openURL(url).catch(()=>WebBrowser.openBrowserAsync(url).catch(()=>Alert.alert('開けませんでした','通信環境を確認してください。')))};
  const [tab, setTab] = useState<'requests'|'blogs'>(initialTab === 'requests' ? 'requests' : 'blogs');
  const mine = profile?.id === user?.userId;
  const [followBusy,setFollowBusy] = useState(false);
  const following=profile?.following??false;
  useFocusEffect(useCallback(()=>{
    let alive=true;
    if(id)memberApi.profile(id).then(value=>{if(alive){setProfile(value);setError('')}}).catch(cause=>{if(alive){setProfile(null);setError(cause instanceof Error?cause.message:'読み込めませんでした。')}});
    return()=>{alive=false};
  },[id]));
  const changeFollow=async()=>{
    if(!profile||followBusy)return;
    setFollowBusy(true);
    try{await socialApi.act({action:'follow',authorId:id,following:!following});setProfile(await memberApi.profile(id));}
    catch(e){Alert.alert('フォローを更新できませんでした',e instanceof Error?e.message:'');}
    finally{setFollowBusy(false);}
  };
  return (
    <View style={{flex:1}}><Screen header floatingAction={selfTab}>
      {!profile ? <Text style={styles.lead}>{error || '読み込んでいます…'}</Text> : <>
        <View style={styles.socialFrame}>
        <View style={styles.cover}><ProfileBackground design={profile.design}/>
          {!selfTab&&<Pressable accessibilityRole="button" accessibilityLabel="戻る" style={[styles.settingsGear,styles.coverBack]} onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}><Ionicons name="chevron-back" size={26} color={AppColors.blueDark}/></Pressable>}
          <View style={styles.coverActions}>{!!profile.facebookUrl&&<Pressable accessibilityRole="link" accessibilityLabel={`${profile.displayName}さんのFacebookを開く`} style={styles.settingsGear} onPress={()=>Linking.openURL(profile.facebookUrl).catch(()=>Alert.alert('Facebookを開けませんでした。'))}><Ionicons name="logo-facebook" size={28} color="#0866ff"/></Pressable>}
          {mine?<Pressable accessibilityRole="button" accessibilityLabel="設定" style={styles.settingsGear} onPress={()=>router.push('/settings')}><Ionicons name="settings-outline" size={23} color={AppColors.blueDark}/></Pressable>:<Pressable accessibilityRole="button" accessibilityLabel="通報・ブロック" accessibilityState={{expanded:more}} style={styles.settingsGear} onPress={()=>setMore(v=>!v)}><Ionicons name="ellipsis-horizontal" size={25} color={AppColors.blueDark}/></Pressable>}</View>
        </View>
        <View style={styles.socialCard}>
          <View style={styles.avatarOverlap}><Avatar path={profile.avatarUrl} name={profile.displayName} size={100}/></View>
          <Text style={styles.name}>{profile.displayName}</Text>
          <Text style={styles.companyName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{profile.company||'会社名なし'}</Text>
          {mine&&stats&&<Text style={styles.membershipBadge}>{contractedMembershipLabel(stats)}</Text>}
          <View style={styles.counts}><Text style={styles.countText}>{profile.followerCount??0} フォロワー</Text><Text style={styles.countDot}>・</Text><Text style={styles.countText}>{profile.followingCount??0} フォロー中</Text><Text style={styles.countDot}>・</Text><Text style={styles.countText}>{profile.postCount??0} 投稿</Text></View>
          {!!profile.companyPr&&<Text style={styles.pr}>{profile.companyPr}</Text>}
          {!mine&&<View style={styles.actions}><Pressable style={styles.followButton} disabled={followBusy} onPress={()=>void changeFollow()}><Ionicons name="person-circle-outline" size={20} color={AppColors.blueDark}/><Text style={styles.followText}>{following?'フォロー中（解除）':'フォローする'}</Text></Pressable><Pressable style={[styles.action,{backgroundColor:themeColor(profile.design?.theme??'blue')}]} onPress={()=>router.push({pathname:'/thread',params:{chat:`dm:${profile.id}`,name:profile.displayName}})}><Ionicons name="chatbox-outline" size={18} color="#fff"/><Text style={styles.actionText}>メッセージ</Text></Pressable></View>}
        </View>
        <View style={styles.businessCard} accessibilityLabel="事業情報">
          <View style={styles.businessHead}>
            <View style={styles.businessMark}><Ionicons name="briefcase-outline" size={20} color={AppColors.blueDark} accessible={false}/></View>
            <Text style={styles.businessTitle} accessibilityRole="header">事業情報</Text>
          </View>
          <BusinessRow label="業種">
            <View style={styles.industryTags}>{profile.industries.length?profile.industries.map((industry,index)=><Text key={industry+index} style={styles.industryChip}>{industry}</Text>):<Text style={styles.businessValue}>未設定</Text>}</View>
          </BusinessRow>
          <BusinessRow label="活動エリア"><View style={styles.businessArea}><Ionicons name="location-outline" size={15} color="#537da7" accessible={false}/><Text style={styles.businessValue}>{profile.businessArea||'指定なし'}</Text></View></BusinessRow>
          {!!profile.positionTitle&&<BusinessRow label="役職"><Text style={styles.businessValue}>{profile.positionTitle}</Text></BusinessRow>}
        </View>{!mine&&more&&<View style={styles.businessDetails}>
            {!mine && <Pressable accessibilityRole="button" style={styles.businessDetailAction} onPress={() => setReporting(true)}><Text style={styles.link}>この会員に異議申し立て</Text></Pressable>}
            {!mine && <Pressable accessibilityRole="button" style={styles.businessDetailAction} onPress={() => Alert.alert('この会員をブロックしますか？', 'この方の案件とメッセージは表示されなくなり、相手からも連絡できなくなります。', [
              { text: 'キャンセル', style: 'cancel' },
              { text: 'ブロックする', style: 'destructive', onPress: () => { void safetyApi.block(profile.id).then(() => router.back()).catch((cause) => setError(cause instanceof Error ? cause.message : 'ブロックできませんでした。')); } },
            ])}><Text style={styles.businessDanger}>この会員をブロック</Text></Pressable>}
            {reporting && !mine && <MemberReportSheet targetKind="member" targetId={profile.id} title={`${profile.displayName}さん`} onClose={() => setReporting(false)} />}
          </View>}{mine&&stats&&<View style={styles.privateTools} accessibilityLabel="自分だけのメニュー"><View style={styles.toolsHeading}><Text style={styles.section}>会員メニュー</Text><Text style={styles.privateBadge}>自分だけに表示</Text></View><View style={styles.toolsGrid}>{([{label:'オファー',icon:'mail-outline',go:()=>router.push('/offers')},{label:'自分の投稿',icon:'documents-outline',go:()=>router.push('/posts')},{label:'ブログ管理',icon:'newspaper-outline',go:()=>router.push('/posts')},{label:'広告管理',icon:'megaphone-outline',go:()=>openAdSheet()},{label:'探す目的',icon:'search-outline',go:()=>router.push('/keywords')},{label:'仲間を招待',icon:'person-add-outline',go:()=>router.push('/invite')}] as const).map(tile=><Pressable accessibilityRole="button" key={tile.label} style={styles.toolsTile} onPress={tile.go}><View>{tile.label==='ブログ管理'?<Svg width={27} height={27} viewBox="0 0 24 24" fill="none"><Path d="M12 6.8C9.5 4.8 6.5 4.1 3 5.2v14c3.5-1.1 6.5-.4 9 1.6 2.5-2 5.5-2.7 9-1.6v-14c-3.5-1.1-6.5-.4-9 1.6v14" stroke={AppColors.blueDark} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"/><Path d="M6 8.6c1.3-.2 2.4.1 3.7.7M6 12c1.3-.2 2.4.1 3.7.7M14.3 9.3c1.3-.6 2.4-.9 3.7-.7M14.3 12.7c1.3-.6 2.4-.9 3.7-.7" stroke={AppColors.blueDark} strokeWidth={1.7} strokeLinecap="round"/></Svg>:<Ionicons name={tile.icon} size={27} color={AppColors.blueDark}/>}</View><Text style={styles.toolLabel}>{tile.label}</Text></Pressable>)}</View>{!!board.dashboardHref&&<Pressable accessibilityRole="button" style={styles.toolsAdmin} onPress={openDashboard}><Text style={styles.link}>管理ダッシュボード</Text><Ionicons name="chevron-forward" size={18} color={AppColors.blueDark}/></Pressable>}<Pressable accessibilityRole="button" accessibilityState={{expanded:favoritesOpen}} style={styles.toolsAdmin} onPress={()=>setFavoritesOpen(v=>!v)}><Text style={styles.link}>お気に入りした案件 {favorites.length}件</Text><Ionicons name={favoritesOpen?'chevron-up':'chevron-down'} size={18} color={AppColors.blueDark}/></Pressable>{favoritesOpen&&(favorites.length?<View style={{gap:8}}>{favorites.map(item=><HomeRequestCard key={item.id} item={item} favorite onOpen={()=>{void board.rememberView(item.id);router.push({pathname:'/request/[id]',params:{id:item.id}})}} onFavorite={()=>void board.toggleFavorite(item.id)}/>)}</View>:<Text style={styles.meta}>カードのハートを押すと、ここにまとまります。</Text>)}</View>}<View style={styles.content}><View style={{flexDirection:'row',gap:12}}>
          <Pressable onPress={()=>setTab('blogs')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='blogs'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='blogs'}}><Text style={styles.link}>ブログ</Text></Pressable>
          <Pressable onPress={()=>setTab('requests')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='requests'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='requests'}}><Text style={styles.link}>仕事の依頼</Text></Pressable>
        </View>
        {tab==='blogs' ? <SocialList scope="author" authorId={profile.id} compact /> : <>
        <Text style={styles.section}>いま出している案件　{profile.requests.length}件</Text>
        {profile.requests.length ? profile.requests.map((item) => (
          <Pressable key={item.id} style={styles.requestRow} onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })} accessibilityRole="button">
            <ProfileListThumb key={item.thumbUrl} path={item.thumbUrl}/><View style={{flex:1,minWidth:0,gap:4}}><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.meta}>{workIntentLabel(item.workIntent)}・{budgetText(item)}・{item.area||'エリア指定なし'}</Text></View><Ionicons name="chevron-forward" size={16} color={AppColors.blueDark}/>
          </Pressable>
        )) : <Text style={styles.lead}>募集中の案件はありません。</Text>}
        </>}</View></View>
      </>}
    </Screen>{!selfTab&&<View style={[styles.footer,{height:appTabBarHeight(insets.bottom,fontScale),paddingBottom:tabBarBottomPadding(insets.bottom)}]}><View style={styles.footerPill}>{([{label:'ホーム',icon:'home-outline',path:'/(tabs)'},{label:'ブログ',icon:'book-outline',path:'/(tabs)/feed'},{label:'メッセージ',icon:'chatbubble-outline',path:'/(tabs)/messages'},{label:'プロフィール',icon:'person-circle-outline',path:'/(tabs)/profile'}] as const).map(tab=><Pressable key={tab.label} accessibilityLabel={tab.label} accessibilityRole="button" accessibilityState={{selected:tab.label==='プロフィール'}} onPress={()=>router.replace(tab.path)} style={[styles.footerTab,tab.label==='プロフィール'&&{backgroundColor:'#fff'}]}><Ionicons name={tab.icon} size={tabBarIconSize} color={tab.label==='プロフィール'?AppColors.blue:'#fff'}/>{tab.label==='メッセージ'&&board.unread>0&&<Text style={styles.footerBadge}>{board.unread>99?'99+':board.unread}</Text>}</Pressable>)}</View></View>}</View>
  );
}

function BusinessRow({label,children}:{label:string;children:React.ReactNode}) {
  return <View style={styles.businessRow}><Text style={styles.businessLabel}>{label}</Text><View style={styles.businessRowContent}>{children}</View></View>;
}

const styles = StyleSheet.create({identityTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:5,minHeight:44},identityActions:{flexDirection:'row',alignItems:'center',gap:7},facebookIcon:{width:44,height:44,borderRadius:22,backgroundColor:'#eef4ff',alignItems:'center',justifyContent:'center'},companyName:{fontSize:14,color:AppColors.muted,fontWeight:'700',lineHeight:19,textAlign:'center',maxWidth:'100%'},
  privateTools:{marginTop:10,marginBottom:2,padding:12,backgroundColor:'#fff',gap:9},toolsHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},privateBadge:{color:'#667b90',backgroundColor:'#e9f1f8',borderRadius:20,paddingHorizontal:7,paddingVertical:4,fontSize:10,fontWeight:'700'},toolsGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8,marginVertical:7},toolsTile:{width:'31%',aspectRatio:1,alignItems:'center',justifyContent:'center',gap:9,borderWidth:1,borderColor:'#e0e9f3',backgroundColor:'#f7fbff',borderRadius:10,padding:5},toolCount:{position:'absolute',right:-9,top:-7,backgroundColor:'#dc3b48',color:'#fff',borderRadius:12,paddingHorizontal:4,fontSize:10,fontWeight:'800'},toolLabel:{fontSize:11,fontWeight:'800',color:'#174979'},toolsAdmin:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:8,backgroundColor:'#edf5ff',borderRadius:9},requestRow:{flexDirection:'row',alignItems:'center',gap:10,padding:9,minHeight:64,borderWidth:1,borderColor:AppColors.line,backgroundColor:'#fff',borderRadius:10},
  settingsGear:{flexShrink:0,width:40,height:40,borderRadius:20,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',shadowColor:'#19344e',shadowOpacity:.13,shadowRadius:4,shadowOffset:{width:0,height:2},elevation:2},
  socialFrame:{backgroundColor:'#f2f5f8',marginHorizontal:-16,marginTop:-16,overflow:'hidden',paddingBottom:10},
  cover:{height:176,backgroundColor:'#c6d6e8'},coverBack:{position:'absolute',top:12,left:12},coverActions:{position:'absolute',right:12,top:12,flexDirection:'row',gap:8},
  socialCard:{marginTop:-16,paddingHorizontal:15,paddingBottom:20,backgroundColor:'#fff',borderTopLeftRadius:24,borderTopRightRadius:24,gap:7,alignItems:'center'},
  avatarOverlap:{width:116,height:116,borderRadius:58,borderWidth:2,borderColor:'#d3dfeb',marginTop:-60,backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},
  membershipBadge:{borderRadius:12,paddingHorizontal:9,paddingVertical:4,backgroundColor:'#e8f3ff',color:'#184f89',fontSize:11,fontWeight:'700'},
  actions:{flexDirection:'row',gap:8,width:'100%',marginTop:5},action:{flex:1,minHeight:42,borderRadius:10,justifyContent:'center',alignItems:'center',paddingHorizontal:5,flexDirection:'row',gap:5},actionText:{fontWeight:'900',color:'#fff',fontSize:13,textAlign:'center'},followButton:{flex:1,flexDirection:'row',gap:5,minHeight:42,borderRadius:10,backgroundColor:'#edf1f5',alignItems:'center',justifyContent:'center'},followText:{color:'#203e5a',fontWeight:'800',fontSize:13},
  content:{marginTop:10,padding:12,backgroundColor:'#fff',gap:8},
  counts:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',alignItems:'center',gap:4,marginVertical:5},countText:{fontWeight:'800',fontSize:12,color:'#243a51'},countDot:{fontWeight:'800',color:'#a4b0c0'},
  name: { color: AppColors.ink, fontSize: 24, fontWeight: '900',textAlign:'center' },
  footer:{paddingHorizontal:20,paddingTop:6,backgroundColor:'#f2f5f8'},footerPill:{flex:1,flexDirection:'row',alignItems:'stretch',backgroundColor:'rgba(91,111,132,.90)',borderRadius:999,padding:4,gap:4},footerTab:{flex:1,borderRadius:999,alignItems:'center',justifyContent:'center'},footerBadge:{position:'absolute',top:1,right:7,backgroundColor:'#d73745',color:'#fff',fontSize:10,borderRadius:9,paddingHorizontal:4,paddingVertical:1},
  meta: { marginTop: 3, color: AppColors.muted, fontSize: 13 },
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  businessCard:{marginTop:10,padding:14,gap:8,backgroundColor:'#fff'},
  businessHead:{flexDirection:'row',alignItems:'center',gap:8,minHeight:32},
  businessMark:{width:32,height:32,borderRadius:10,backgroundColor:'#e8f2fc',alignItems:'center',justifyContent:'center'},
  businessTitle:{fontSize:15,fontWeight:'900',color:AppColors.ink,flex:1},
  businessMore:{flexDirection:'row',alignItems:'center',gap:3,minHeight:44,paddingLeft:8},
  businessMoreText:{fontSize:12,fontWeight:'800',color:AppColors.blueDark},
  businessRow:{flexDirection:'row',alignItems:'center',gap:8,paddingTop:8,borderTopColor:'#edf0f5',borderTopWidth:1},
  businessLabel:{width:65,flexShrink:0,fontSize:11,fontWeight:'700',color:'#6d8297'},
  businessRowContent:{flex:1,minWidth:0},
  businessValue:{color:AppColors.ink,fontSize:12,fontWeight:'800',flexShrink:1,lineHeight:18},
  industryTags:{flexDirection:'row',flexWrap:'wrap',gap:4},
  industryChip:{maxWidth:'100%',backgroundColor:'#edf5fc',color:'#174979',paddingVertical:4,paddingHorizontal:6,borderRadius:6,overflow:'hidden',fontSize:11,fontWeight:'800'},
  businessArea:{flexDirection:'row',alignItems:'center',gap:4},
  profileSafety:{marginHorizontal:12,alignItems:'flex-end'},
  businessDetails:{borderTopWidth:1,borderTopColor:'#edf0f5',padding:10,gap:4,backgroundColor:'#fff'},
  businessDetailAction:{minHeight:44,flexDirection:'row',alignItems:'center',gap:8},
  businessDanger:{color:'#b33440',fontWeight:'800',fontSize:13},
  pr: { color: '#40506A', fontSize: 14, lineHeight: 22,textAlign:'center' },
  link: { color: AppColors.blue, fontWeight: '800' },
  section: { marginTop: 8, color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  card: { padding: 12, gap: 4, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  kind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  cardTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
});
