import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { ProfileBackground } from '@/components/profile-background';
import { themeColor } from '@/constants/profile-design';
import { Avatar } from '@/components/chrome';
import { SocialList, ProfileListThumb } from '@/components/social-feed';
import { socialApi } from '@/lib/social';
import { AppColors } from '@/constants/app';
import { memberApi, safetyApi, type MemberProfile } from '@/lib/api';
import { MemberReportSheet } from '@/components/member-report-sheet';
import { RankCardThumbnail, HomeRequestCard } from '@/components/cards';
import { RankPerksModal } from '@/components/rank-perks-modal';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { budgetText, workIntentLabel, memberNoLabel } from '@/lib/board-view';
import { useAdSheet } from '@/lib/ad-sheet';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
import { rankThresholds } from '@/constants/rank-perks';
import * as WebBrowser from 'expo-web-browser';

export default function MemberScreen({selfTab=false}:{selfTab?:boolean}={}) {
  const { id: memberId, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user } = useAuth();
  const board=useBoard();const {stats}=board;const {openAdSheet}=useAdSheet();
  const id=selfTab?(stats?.memberId||user?.userId||''):memberId;
  const insets=useSafeAreaInsets();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [error, setError] = useState('');
  const [more,setMore]=useState(false);
  const [reporting, setReporting] = useState(false);
  const [perksOpen,setPerksOpen]=useState(false);const [favoritesOpen,setFavoritesOpen]=useState(false);
  const favorites=board.favoriteIds.map(id=>board.requests.find(r=>r.id===id)).filter(r=>r!=null);
  const rankStart=stats?rankThresholds[Math.max(0,stats.level-1)]??0:0;
  const progress=stats?(stats.level>=rankThresholds.length?100:Math.max(0,Math.min(100,(stats.inviteCount-rankStart)/Math.max(1,stats.nextRankAt-rankStart)*100))):0;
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
    <View style={{flex:1}}><Screen>
      {selfTab?<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{color:AppColors.ink,fontWeight:'900',fontSize:24}}>プロフィール</Text></View>:<BackBar title="プロフィール" />}
      {!profile ? <Text style={styles.lead}>{error || '読み込んでいます…'}</Text> : <>
        <View style={styles.socialFrame}><ProfileBackground design={profile.design}/><View style={styles.socialCard}><View style={styles.head}>
          <View style={styles.avatarOverlap}><Avatar path={profile.avatarUrl} name={profile.displayName} size={72}/></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.meta}>{[profile.positionTitle, profile.company].filter(Boolean).join('｜')}</Text>
            {mine&&<Text style={styles.meta}>{profile.rank}</Text>}
          </View>
          {mine&&<Pressable accessibilityRole="button" accessibilityLabel="設定" style={styles.settingsGear} onPress={()=>router.push('/settings')}><Ionicons name="settings-outline" size={23} color={AppColors.blueDark}/></Pressable>}
        </View>
        {!!profile.companyPr && <Text style={styles.pr}>{profile.companyPr}</Text>}
        <View style={styles.counts}><View style={styles.count}><Text style={styles.countNumber}>{profile.followingCount??0}</Text><Text style={styles.meta}>フォロー中</Text></View><View style={styles.count}><Text style={styles.countNumber}>{profile.followerCount??0}</Text><Text style={styles.meta}>フォロワー</Text></View><View style={styles.count}><Text style={styles.countNumber}>{profile.postCount??0}</Text><Text style={styles.meta}>投稿</Text></View></View>
        {!mine&&<View style={styles.actions}><Pressable style={[styles.action,{backgroundColor:themeColor(profile.design?.theme??'blue')}]} disabled={followBusy} onPress={()=>void changeFollow()}><Text style={styles.actionText}>{following?'フォロー中（解除）':'フォローする'}</Text></Pressable><Pressable style={styles.outline} onPress={()=>router.push({pathname:'/thread',params:{chat:`dm:${profile.id}`,name:profile.displayName}})}><Text style={styles.link}>メッセージ</Text></Pressable></View>}
        <Pressable onPress={()=>setMore(v=>!v)}><Text style={styles.link}>事業情報・その他 {more?'⌃':'⌄'}</Text></Pressable>
        {more&&<><Fact label="業種" value={profile.industries.join('・')||'未設定'}/><Fact label="活動エリア" value={profile.businessArea||'指定なし'}/>
        {!mine && <Pressable onPress={() => setReporting(true)}><Text style={styles.link}>この会員に異議申し立て</Text></Pressable>}
        {!mine && <Pressable onPress={() => Alert.alert('この会員をブロックしますか？', 'この方の案件とメッセージは表示されなくなり、相手からも連絡できなくなります。', [
          { text: 'キャンセル', style: 'cancel' },
          { text: 'ブロックする', style: 'destructive', onPress: () => { void safetyApi.block(profile.id).then(() => router.back()).catch((cause) => setError(cause instanceof Error ? cause.message : 'ブロックできませんでした。')); } },
        ])}><Text style={styles.link}>この会員をブロック</Text></Pressable>}
        {reporting && !mine && <MemberReportSheet targetKind="member" targetId={profile.id} title={`${profile.displayName}さん`} onClose={() => setReporting(false)} />}
        {!!profile.facebookUrl && <Pressable onPress={() => Linking.openURL(profile.facebookUrl)}><Text style={styles.link}>Facebookを開く</Text></Pressable>}
        </>}</View>{mine&&stats&&<Pressable accessibilityRole="button" accessibilityLabel="ステータスカード（自分だけに表示）" onPress={()=>setPerksOpen(true)} style={styles.privateStatus}><RankCardThumbnail rank={stats.rank}/><View style={{flex:1,minWidth:0,gap:3}}><Text style={styles.privateStatusLabel}>ステータスカード・自分のみ</Text><Text style={styles.privateStatusRank}>{stats.rank}</Text><Text style={styles.privateStatusLabel}>レベル {stats.level}　招待 {stats.inviteCount}人{stats.memberNo>0?`　${memberNoLabel(stats.memberNo)}`:null}</Text></View><Ionicons name="chevron-forward" size={18} color={AppColors.blueDark}/></Pressable>}{mine&&stats&&<View style={styles.privateTools} accessibilityLabel="自分だけのメニュー"><View style={styles.toolsHeading}><Text style={styles.section}>会員メニュー</Text><Text style={styles.privateBadge}>自分だけに表示</Text></View><View style={styles.progressCopy}><Text style={styles.privateStatusLabel}>{stats.level>=rankThresholds.length?'最高ランクに到達':`あと${Math.max(0,stats.nextRankAt-stats.inviteCount)}人の招待でランクアップ`}</Text><Text style={styles.privateStatusLabel}>参加 {stats.inviteCount}人</Text></View><View style={styles.progressTrack}><View style={[styles.progressBar,{width:`${progress}%`}]}/></View><View style={styles.toolsGrid}>{([{label:'オファー',icon:'mail-outline',go:()=>router.push('/offers')},{label:'自分の投稿',icon:'documents-outline',go:()=>router.push('/posts')},{label:'ブログ管理',icon:'newspaper-outline',go:()=>router.push('/posts')},{label:'広告管理',icon:'megaphone-outline',go:()=>openAdSheet()},{label:'探す目的',icon:'search-outline',go:()=>router.push('/keywords')},{label:'仲間を招待',icon:'person-add-outline',go:()=>router.push('/invite')}] as const).map(tile=><Pressable accessibilityRole="button" key={tile.label} style={styles.toolsTile} onPress={tile.go}><View><Ionicons name={tile.icon} size={27} color={AppColors.blueDark}/></View><Text style={styles.toolLabel}>{tile.label}</Text></Pressable>)}</View>{!!board.dashboardHref&&<Pressable accessibilityRole="button" style={styles.toolsAdmin} onPress={openDashboard}><Text style={styles.link}>管理ダッシュボード</Text><Ionicons name="chevron-forward" size={18} color={AppColors.blueDark}/></Pressable>}<Pressable accessibilityRole="button" accessibilityState={{expanded:favoritesOpen}} style={styles.toolsAdmin} onPress={()=>setFavoritesOpen(v=>!v)}><Text style={styles.link}>お気に入りした案件 {favorites.length}件</Text><Ionicons name={favoritesOpen?'chevron-up':'chevron-down'} size={18} color={AppColors.blueDark}/></Pressable>{favoritesOpen&&(favorites.length?<View style={{gap:8}}>{favorites.map(item=><HomeRequestCard key={item.id} item={item} favorite onOpen={()=>{void board.rememberView(item.id);router.push({pathname:'/request/[id]',params:{id:item.id}})}} onFavorite={()=>void board.toggleFavorite(item.id)}/>)}</View>:<Text style={styles.meta}>カードのハートを押すと、ここにまとまります。</Text>)}</View>}<View style={styles.content}><View style={{flexDirection:'row',gap:12}}>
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
    </Screen>{mine&&stats&&perksOpen&&<RankPerksModal stats={stats} onClose={()=>setPerksOpen(false)}/>}{!selfTab&&<View style={{flexDirection:'row',borderTopWidth:1,borderColor:AppColors.line,backgroundColor:'#fff',paddingBottom:insets.bottom,paddingTop:7}}>{([{label:'ホーム',icon:'home-outline',path:'/(tabs)'},{label:'ブログ',icon:'newspaper-outline',path:'/(tabs)/feed'},{label:'メッセージ',icon:'chatbubble-outline',path:'/(tabs)/messages'},{label:'プロフィール',icon:'person-outline',path:'/(tabs)/profile'}] as const).map(tab=><Pressable key={tab.label} accessibilityRole="button" onPress={()=>router.replace(tab.path)} style={{flex:1,alignItems:'center',justifyContent:'center',minHeight:50,gap:3}}><Ionicons name={tab.icon} size={23} color={tab.label==='プロフィール'?AppColors.blue:'#8795a9'}/><Text style={{fontSize:11,fontWeight:'800',color:AppColors.ink}}>{tab.label}</Text></Pressable>)}</View>}</View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <View style={styles.fact}><Text style={styles.factLabel}>{label}</Text><Text style={styles.factValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  privateTools:{marginHorizontal:12,marginTop:12,marginBottom:2,padding:12,backgroundColor:'#fff',borderRadius:14,borderWidth:1,borderColor:'#dbe8f5',gap:9},toolsHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},privateBadge:{color:'#667b90',backgroundColor:'#e9f1f8',borderRadius:20,paddingHorizontal:7,paddingVertical:4,fontSize:10,fontWeight:'700'},progressCopy:{flexDirection:'row',justifyContent:'space-between',gap:4},progressTrack:{height:5,borderRadius:8,backgroundColor:'#dbe8f5',overflow:'hidden'},progressBar:{height:5,backgroundColor:AppColors.blue,borderRadius:8},toolsGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8,marginVertical:7},toolsTile:{width:'31%',aspectRatio:1,alignItems:'center',justifyContent:'center',gap:9,borderWidth:1,borderColor:'#e0e9f3',backgroundColor:'#f7fbff',borderRadius:10,padding:5},toolCount:{position:'absolute',right:-9,top:-7,backgroundColor:'#dc3b48',color:'#fff',borderRadius:12,paddingHorizontal:4,fontSize:10,fontWeight:'800'},toolLabel:{fontSize:11,fontWeight:'800',color:'#174979'},toolsAdmin:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:8,backgroundColor:'#edf5ff',borderRadius:9},requestRow:{flexDirection:'row',alignItems:'center',gap:10,padding:9,minHeight:64,borderWidth:1,borderColor:AppColors.line,backgroundColor:'#fff',borderRadius:10},
  settingsGear:{alignSelf:'flex-start',flexShrink:0,width:39,height:39,borderRadius:20,backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},privateStatus:{alignSelf:'stretch',marginHorizontal:12,marginTop:14,marginBottom:2,paddingVertical:9,paddingHorizontal:11,borderRadius:12,borderWidth:1,borderColor:'#dbe8f5',backgroundColor:'#f7fbff',flexDirection:'row',alignItems:'center',gap:12},privateStatusRank:{color:'#174979',fontSize:19,fontWeight:'900'},privateStatusLabel:{color:'#526b84',fontSize:10},socialFrame:{borderRadius:14,overflow:'hidden',backgroundColor:'#eaf4ff',paddingBottom:12},socialCard:{marginHorizontal:12,marginTop:16,padding:12,paddingTop:16,backgroundColor:'#fff',borderRadius:14,gap:7},avatarOverlap:{borderRadius:42,borderWidth:4,borderColor:'#fff',marginTop:0,backgroundColor:'#fff'},actions:{flexDirection:'row',gap:8},action:{flex:1,minHeight:40,borderRadius:10,justifyContent:'center',alignItems:'center',paddingHorizontal:5},actionText:{fontWeight:'900',color:'#fff',fontSize:12,textAlign:'center'},outline:{flex:1,borderWidth:1.5,borderColor:AppColors.blue,borderRadius:10,alignItems:'center',justifyContent:'center',minHeight:40},content:{margin:12,marginBottom:0,padding:10,borderRadius:14,backgroundColor:'#fff',gap:8},
  counts:{flexDirection:'row',justifyContent:'center',gap:28,padding:10,borderRadius:12,backgroundColor:'#fff'},count:{alignItems:'center',flex:1},countNumber:{fontSize:22,fontWeight:'900',color:AppColors.ink},
  head: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  name: { color: AppColors.ink, fontSize: 22, fontWeight: '800' },
  meta: { marginTop: 3, color: AppColors.muted, fontSize: 13 },
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  fact: { gap: 2 },
  factLabel: { color: '#8190A5', fontSize: 12, fontWeight: '700' },
  factValue: { color: AppColors.ink, fontSize: 15, fontWeight: '700' },
  pr: { color: '#40506A', fontSize: 15, lineHeight: 24 },
  link: { color: AppColors.blue, fontWeight: '800' },
  section: { marginTop: 8, color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  card: { padding: 12, gap: 4, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  kind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  cardTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
});
