import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { Avatar } from '@/components/chrome';
import { SocialList } from '@/components/social-feed';
import { socialApi } from '@/lib/social';
import { AppColors } from '@/constants/app';
import { memberApi, safetyApi, type MemberProfile } from '@/lib/api';
import { MemberReportSheet } from '@/components/member-report-sheet';
import { useAuth } from '@/lib/auth';
import { budgetText, workIntentLabel } from '@/lib/board-view';

export default function MemberScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { user } = useAuth();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [tab, setTab] = useState<'requests'|'blogs'>(initialTab === 'blogs' ? 'blogs' : 'requests');
  useEffect(() => {
    if (!id) return;
    memberApi.profile(id).then(setProfile).catch((cause) => setError(cause instanceof Error ? cause.message : '読み込めませんでした。'));
  }, [id]);
  const mine = profile?.id === user?.userId;
  const [following,setFollowing] = useState<boolean|null>(null);
  const [followBusy,setFollowBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    setFollowing(null);
    if (id) socialApi.list({scope:'author',authorId:id}).then(r=>{if(alive)setFollowing(r.following ?? r.posts[0]?.following ?? false);}).catch(()=>undefined);
    return () => {alive=false;};
  },[id]));
  const changeFollow=async()=>{
    if(following===null||followBusy)return;
    setFollowBusy(true);
    try{await socialApi.act({action:'follow',authorId:id,following:!following});setFollowing(!following);}
    catch(e){Alert.alert('フォローを更新できませんでした',e instanceof Error?e.message:'');}
    finally{setFollowBusy(false);}
  };
  return (
    <Screen>
      <BackBar title="プロフィール" />
      {!profile ? <Text style={styles.lead}>{error || '読み込んでいます…'}</Text> : <>
        <View style={styles.head}>
          <Avatar path={profile.avatarUrl} name={profile.displayName} size={72} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile.displayName}</Text>
            <Text style={styles.meta}>{[profile.positionTitle, profile.company].filter(Boolean).join('｜')}</Text>
            <Text style={styles.meta}>{profile.rank}</Text>
          </View>
        </View>
        {!!profile.companyPr && <Text style={styles.pr}>{profile.companyPr}</Text>}
        <Fact label="業種" value={profile.industries.join('・') || '未設定'} />
        <Fact label="活動エリア" value={profile.businessArea || '指定なし'} />
        <Fact label="オファー" value={`${profile.introCount}件`} />
        {!mine && following!==null && <PrimaryButton disabled={followBusy} label={following?'フォローを解除する':'フォローする'} onPress={()=>void changeFollow()}/>}
        {!mine && <PrimaryButton label={`${profile.displayName}さんにメッセージを送る`} onPress={() => router.push({ pathname: '/thread', params: { chat: `dm:${profile.id}`, name: profile.displayName } })} />}
        {!mine && <Pressable onPress={() => setReporting(true)}><Text style={styles.link}>この会員に異議申し立て</Text></Pressable>}
        {!mine && <Pressable onPress={() => Alert.alert('この会員をブロックしますか？', 'この方の案件とメッセージは表示されなくなり、相手からも連絡できなくなります。', [
          { text: 'キャンセル', style: 'cancel' },
          { text: 'ブロックする', style: 'destructive', onPress: () => { void safetyApi.block(profile.id).then(() => router.back()).catch((cause) => setError(cause instanceof Error ? cause.message : 'ブロックできませんでした。')); } },
        ])}><Text style={styles.link}>この会員をブロック</Text></Pressable>}
        {reporting && !mine && <MemberReportSheet targetKind="member" targetId={profile.id} title={`${profile.displayName}さん`} onClose={() => setReporting(false)} />}
        {!!profile.facebookUrl && <Pressable onPress={() => Linking.openURL(profile.facebookUrl)}><Text style={styles.link}>Facebookを開く</Text></Pressable>}
        <View style={{flexDirection:'row',gap:12}}>
          <Pressable onPress={()=>setTab('requests')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='requests'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='requests'}}><Text style={styles.link}>募集中の案件</Text></Pressable>
          <Pressable onPress={()=>setTab('blogs')} style={{flex:1,padding:12,borderBottomWidth:2,borderColor:tab==='blogs'?AppColors.blue:'transparent'}} accessibilityRole="tab" accessibilityState={{selected:tab==='blogs'}}><Text style={styles.link}>活動ブログ</Text></Pressable>
        </View>
        {tab==='blogs' ? <SocialList scope="author" authorId={profile.id} /> : <>
        <Text style={styles.section}>いま出している案件　{profile.requests.length}件</Text>
        {profile.requests.length ? profile.requests.map((item) => (
          <Pressable key={item.id} style={styles.card} onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}>
            <Text style={styles.kind}>{workIntentLabel(item.workIntent)}</Text>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.meta}>{budgetText(item)}　{item.area || 'エリア指定なし'}</Text>
          </Pressable>
        )) : <Text style={styles.lead}>募集中の案件はありません。</Text>}
        </>}
      </>}
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <View style={styles.fact}><Text style={styles.factLabel}>{label}</Text><Text style={styles.factValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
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
