import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { HomeRequestCard, RankCard } from '@/components/cards';
import { Screen } from '@/components/chrome';
import { RankPerksModal } from '@/components/rank-perks-modal';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { rankNames, rankThresholds } from '@/constants/rank-perks';
import { apiBaseUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { useAdSheet } from '@/lib/ad-sheet';
import { memberNoLabel } from '@/lib/board-view';

const tiles = [
  { key: 'offers', label: 'オファー', icon: 'mail-outline' as const, href: '/offers' },
  { key: 'posts', label: '自分の投稿', icon: 'documents-outline' as const, href: '/posts' },
];

export default function ProfileScreen() {
  const { user } = useAuth();
  const board = useBoard();
  const {openAdSheet}=useAdSheet();
  const stats = board.stats;
  const [perksOpen, setPerksOpen] = useState(false);
  const favorites = board.favoriteIds.map((id) => board.requests.find((item) => item.id === id)).filter((item) => item != null);

  const level = stats?.level ?? 1;
  const rankStart = rankThresholds[Math.max(0, level - 1)] ?? 0;
  const progress = !stats || level >= rankThresholds.length ? 100 : Math.max(0, Math.min(100, ((stats.inviteCount - rankStart) / Math.max(1, stats.nextRankAt - rankStart)) * 100));
  const invitesLeft = stats ? Math.max(0, stats.nextRankAt - stats.inviteCount) : 0;
  const atTop = level >= rankNames.length;
  const received = board.threads.filter((thread) => thread.kind !== 'dm' && !thread.offer.mine).length;

  function openDashboard() {
    const href = board.dashboardHref;
    if (!href) return;
    const url = href.startsWith('http') ? href : `${apiBaseUrl || serviceUrl}${href}`;
    Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url).catch(() => Alert.alert('開けませんでした', '通信環境を確認してください。')));
  }

  return (
    <Screen floatingAction header>
      <View style={styles.heading}>
        <View><Text style={styles.eyebrow}>MY PAGE</Text><Text style={styles.title}>会員機能・その他</Text></View>
        <Pressable style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsPressed]} onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="設定">
          <Ionicons name="settings-outline" size={25} color={AppColors.blueDark} accessible={false} />
        </Pressable>
      </View>
      {!!board.dashboardHref && (
        <Pressable style={styles.dashboard} onPress={openDashboard}>
          <Text style={styles.dashboardText}>管理ダッシュボード</Text>
          <Text style={styles.dashboardGo}>›</Text>
        </Pressable>
      )}
      {stats && <RankCard rank={stats.rank} memberNo={memberNoLabel(stats.memberNo)} name={stats.displayName || user?.displayName || ''} onPress={() => setPerksOpen(true)} />}
      {stats && (
        <Pressable style={styles.progress} accessibilityRole="button" accessibilityHint="ランクの特典を開きます" onPress={() => setPerksOpen(true)}>
          <View style={styles.progressCopy}>
            <Text style={styles.progressTitle}>{atTop ? '最高ランクに到達' : `あと${invitesLeft}人の招待でランクアップ`}</Text>
            <Text style={styles.progressMeta}>参加した仲間 {stats.inviteCount}人・オファー {stats.introCount}件</Text>
          </View>
          <View style={styles.track}><View style={[styles.bar, { width: `${progress}%` }]} /></View>
        </Pressable>
      )}
      <Pressable style={styles.survey} onPress={() => router.push('/keywords')} accessibilityRole="button">
        <View style={styles.surveyMark}><Ionicons name="document-text-outline" size={22} color="#fff" /></View>
        <View style={{ flex: 1 }}><Text style={styles.surveyTitle}>こんな人を探しています</Text><Text style={styles.surveyNote}>探す目的を選んで、関連する案件のキーワードを登録できます</Text></View>
        <Text style={styles.surveyGo}>›</Text>
      </Pressable>
      <View style={styles.grid}>{tiles.map((tile) => (
        <Pressable key={tile.key} style={styles.tile} onPress={() => router.push(tile.href)}>
          <View style={styles.tileIcon}>
            <Ionicons name={tile.icon} size={22} color={AppColors.blueDark} />
            {tile.key === 'offers' && received > 0 && <Text style={styles.badge}>{received > 99 ? '99+' : received}</Text>}
          </View>
          <Text style={styles.tileTitle}>{tile.label}</Text>
          <Text style={styles.tileNote}>{tile.key === 'offers' && board.threads.some((thread) => thread.offer.mine) ? '出したオファーあり' : ' '}</Text>
        </Pressable>
      ))}</View>
      <Pressable style={styles.dashboard} onPress={()=>openAdSheet()}><Text style={styles.dashboardText}>広告の掲載・管理</Text><Text style={styles.dashboardGo}>›</Text></Pressable>
      {!!stats?.memberId && <Pressable style={styles.dashboard} onPress={() => router.push({pathname:'/member/[id]',params:{id:stats.memberId,tab:'blogs'}})}><Text style={styles.dashboardText}>プロフィール・活動ブログを見る</Text><Text style={styles.dashboardGo}>›</Text></Pressable>}
      <View style={styles.favHead}><Text style={styles.sectionTitle}>お気に入りした案件</Text><Text style={styles.kicker}>{favorites.length ? `${favorites.length}件` : 'まだありません'}</Text></View>
      {favorites.length ? <View style={{ gap: 10 }}>{favorites.map((item) => <HomeRequestCard key={item.id} item={item} favorite onOpen={() => { void board.rememberView(item.id); router.push({ pathname: '/request/[id]', params: { id: item.id } }); }} onFavorite={() => board.toggleFavorite(item.id)} />)}</View> : <Text style={styles.lead}>カードのハートを押すと、ここにまとまります。</Text>}
      {perksOpen && stats && <RankPerksModal stats={stats} onClose={() => setPerksOpen(false)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: AppColors.blue, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: AppColors.ink, fontSize: 26, fontWeight: '900' },
  settingsButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  settingsPressed: { opacity: 0.62 },
  dashboard: { minHeight: 48, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: '#D4E2F2', borderRadius: 12, backgroundColor: '#EDF5FF' },
  dashboardText: { color: '#174F8B', fontSize: 14, fontWeight: '800' },
  dashboardGo: { color: '#174F8B', fontSize: 20, fontWeight: '900' },
  progress: { padding: 14, gap: 8, borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  progressCopy: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  progressTitle: { flex: 1, color: AppColors.ink, fontSize: 13, fontWeight: '900' },
  progressMeta: { color: AppColors.muted, fontSize: 10, fontWeight: '900' },
  track: { height: 7, overflow: 'hidden', borderRadius: 99, backgroundColor: '#E2E9F4' },
  bar: { height: '100%', borderRadius: 99, backgroundColor: AppColors.accent },
  survey: { padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#AED4FF', borderRadius: 16, backgroundColor: '#EAF5FF' },
  surveyMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#0F6FCE' },
  surveyTitle: { color: AppColors.ink, fontSize: 14, fontWeight: '900' },
  surveyNote: { marginTop: 3, color: '#4D6E94', fontSize: 11, fontWeight: '800', lineHeight: 16 },
  surveyGo: { color: '#0F6FCE', fontSize: 22, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', minHeight: 104, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: '#E0E6EF', borderRadius: 16, backgroundColor: '#fff' },
  tileIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#EEF5FF' },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 19, height: 19, paddingHorizontal: 5, overflow: 'hidden', borderRadius: 10, backgroundColor: AppColors.blue, color: '#fff', fontSize: 10, fontWeight: '900', textAlign: 'center', lineHeight: 19 },
  tileTitle: { color: AppColors.ink, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  tileNote: { color: '#93A0B3', fontSize: 9, fontWeight: '700' },
  favHead: { gap: 2 },
  sectionTitle: { color: '#1C2B45', fontSize: 19, fontWeight: '900' },
  kicker: { color: '#8A97AA', fontSize: 11, fontWeight: '700', lineHeight: 18 },
  lead: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
});
