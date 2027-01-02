import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { ProfileBackground } from '@/components/profile-background';
import { themeColor } from '@/constants/profile-design';
import { RemoteImage } from '@/components/remote-image';
import { Avatar } from '@/components/chrome';
import { SocialList } from '@/components/social-feed';
import { socialApi } from '@/lib/social';
import { AppColors } from '@/constants/app';
import { memberApi, safetyApi, type MemberProfile } from '@/lib/api';
import { MemberReportSheet } from '@/components/member-report-sheet';
import { RankCardThumbnail } from '@/components/cards';
import { RankPerksModal } from '@/components/rank-perks-modal';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { budgetText, workIntentLabel } from '@/lib/board-view';

export default function MemberScreen({selfTab=false}:{selfTab?:boolean}={}) {
  const { id: memberId, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user } = useAuth();
  const {stats}=useBoard();
  const id=selfTab?(stats?.memberId||user?.userId||''):memberId;
  const insets=useSafeAreaInsets();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [error, setError] = useState('');
  const [more,setMore]=useState(false);
  const [reporting, setReporting] = useState(false);
  const [perksOpen,setPerksOpen]=useState(false);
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
        <View style={styles.socialFrame}><ProfileBackground design={profile.design}/><View style={styles.cover}>{profile.design?.coverUrl&&<RemoteImage path={profile.design.coverUrl} style={StyleSheet.absoluteFill} cachePolicy="none" alt="カバー画像"/>}{mine&&<Pressable accessibilityRole="button" accessibilityLabel="設定" style={styles.settingsGear} onPress={()=>router.push('/settings')}><Ionicons name="settings-outline" size={23} color={AppColors.blueDark}/></Pressable>}</View><View style={styles.socialCard}><View style={styles.head}>
          <View style={styles.avatarOverlap}><Avatar path={profile.avatarUrl} name={profile.displayName} size={72}/></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.meta}>{[profile.positionTitle, profile.company].filter(Boolean).join('｜')}</Text>
            {mine&&<Text style={styles.meta}>{profile.rank}</Text>}
          </View>
        </View>
        {!!profile.companyPr && <Text style={styles.pr}>{profile.companyPr}</Text>}
        <View style={styles.counts}><View style={styles.count}><Text style={styles.countNumber}>{profile.followingCount??0}</Text><Text style={styles.meta}>フォロー中</Text></View><View style={styles.count}><Text style={styles.countNumber}>{profile.followerCount??0}</Text><Text style={styles.meta}>フォロワー</Text></View><View style={styles.count}><Text style={styles.countNumber}>{profile.postCount??0}</Text><Text style={styles.meta}>投稿</Text></View></View>
        {!mine&&<View style={styles.actions}><Pressable style={[styles.action,{backgroundColor:themeColor(profile.design?.theme??'blue')}]} disabled={followBusy} onPress={()=>void changeFollow()}><Text style={styles.actionText}>{following?'フォロー中（解除）':'フォローする'}</Text></Pressable><Pressable style={styles.outline} onPress={()=>router.push({pathname:'/thread',params:{chat:`dm:${profile.id}`,name:profile.displayName}})}><Text style={styles.link}>メッセージ</Text></Pressable></View>}
        <Pressable onPress={()=>setMore(v=>!v)}><Text style={styles.link}>事業情報・その他 {more?'⌃':'⌄'}</Text></Pressable>
        {more&&<><Fact label="業種" value={profile.industries.join('・')||'未設定'}/><Fact label="活動エリア" value={profile.businessArea||'指定なし'}/>{mine&&<Fact label="オファー" value={`${profile.introCount}件`}/>}
        {!mine && <Pressable onPress={() => setReporting(true)}><Text style={styles.link}>この会員に異議申し立て</Text></Pressable>}
        {!mine && <Pressable onPress={() => Alert.alert('この会員をブロックしますか？', 'この方の案件とメッセージは表示されなくなり、相手からも連絡できなくなります。', [
          { text: 'キャンセル', style: 'cancel' },
          { text: 'ブロックする', style: 'destructive', onPress: () => { void safetyApi.block(profile.id).then(() => router.back()).catch((cause) => setError(cause instanceof Error ? cause.message : 'ブロックできませんでした。')); } },
        ])}><Text style={styles.link}>この会員をブロック</Text></Pressable>}
        {reporting && !mine && <MemberReportSheet targetKind="member" targetId={profile.id} title={`${profile.displayName}さん`} onClose={() => setReporting(false)} />}
        {!!profile.facebookUrl && <Pressable onPress={() => Linking.openURL(profile.facebookUrl)}><Text style={styles.link}>Facebookを開く</Text></Pressable>}
        </>}</View>{mine&&stats&&<Pressable accessibilityRole="button" accessibilityLabel="ステータスカード（自分だけに表示）" onPress={()=>setPerksOpen(true)} style={styles.privateStatus}><RankCardThumbnail rank={stats.rank}/><View style={{flex:1,minWidth:0,gap:3}}><Text style={styles.privateStatusLabel}>ステータスカード・自分のみ</Text><Text style={styles.privateStatusRank}>{stats.rank}</Text><Text style={styles.privateStatusLabel}>レベル {stats.level}　招待 {stats.inviteCount}人</Text></View><Ionicons name="chevron-forward" size={18} color={AppColors.blueDark}/></Pressable>}<View style={styles.content}><View style={{flexDirection:'row',gap:12}}>
          <Pressable onPress={()=>setTab('blogs')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='blogs'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='blogs'}}><Text style={styles.link}>ブログ</Text></Pressable>
          <Pressable onPress={()=>setTab('requests')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='requests'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='requests'}}><Text style={styles.link}>仕事の依頼</Text></Pressable>
        </View>
        {tab==='blogs' ? <SocialList scope="author" authorId={profile.id} compact /> : <>
        <Text style={styles.section}>いま出している案件　{profile.requests.length}件</Text>
        {profile.requests.length ? profile.requests.map((item) => (
          <Pressable key={item.id} style={styles.card} onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}>
            <Text style={styles.kind}>{workIntentLabel(item.workIntent)}</Text>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.meta}>{budgetText(item)}　{item.area || 'エリア指定なし'}</Text>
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
  settingsGear:{position:'absolute',top:10,right:10,width:39,height:39,borderRadius:20,backgroundColor:'#fff',alignItems:'center',justifyContent:'center'},privateStatus:{alignSelf:'stretch',marginHorizontal:12,marginTop:14,marginBottom:2,paddingVertical:9,paddingHorizontal:11,borderRadius:12,borderWidth:1,borderColor:'#dbe8f5',backgroundColor:'#f7fbff',flexDirection:'row',alignItems:'center',gap:12},privateStatusRank:{color:'#174979',fontSize:19,fontWeight:'900'},privateStatusLabel:{color:'#526b84',fontSize:10},socialFrame:{borderRadius:14,overflow:'hidden',backgroundColor:'#eaf4ff',paddingBottom:12},cover:{width:'100%',aspectRatio:2,backgroundColor:'#b5d7f3'},socialCard:{marginHorizontal:12,marginTop:14,padding:12,paddingTop:16,backgroundColor:'#fff',borderRadius:14,gap:7},avatarOverlap:{borderRadius:42,borderWidth:4,borderColor:'#fff',marginTop:0,backgroundColor:'#fff'},actions:{flexDirection:'row',gap:8},action:{flex:1,minHeight:40,borderRadius:10,justifyContent:'center',alignItems:'center',paddingHorizontal:5},actionText:{fontWeight:'900',color:'#fff',fontSize:12,textAlign:'center'},outline:{flex:1,borderWidth:1.5,borderColor:AppColors.blue,borderRadius:10,alignItems:'center',justifyContent:'center',minHeight:40},content:{margin:12,marginBottom:0,padding:10,borderRadius:14,backgroundColor:'#fff',gap:8},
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
