import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { EmptyState, PageHeading, Screen } from '@/components/chrome';
import { RequestCard } from '@/components/request-card';
import { AppColors } from '@/constants/app';
import { serviceName, serviceUrl } from '@/constants/brand';
import { levelFor, rankNames, rankPerks, rankThresholds } from '@/constants/rank-perks';
import { apiBaseUrl, inviteApi, lineApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { memberNoLabel, planLabel } from '@/lib/board-view';
import { hasRegisteredPushToken, registerForPushNotifications, unregisterPushNotifications } from '@/lib/notifications';

const tiles = [
  { key: 'offers', label: 'オファー', note: '届いたものと、出したもの', href: '/offers' },
  { key: 'posts', label: '自分の投稿', note: '掲示板と広告', href: '/posts' },
  { key: 'plan', label: 'プラン', note: 'いまの利用状態', href: '/plan' },
  { key: 'profile', label: 'プロフィール', note: '会社・業種・PR', href: '/profile-edit' },
  { key: 'keywords', label: 'こんな人を探しています', note: 'おすすめのキーワード', href: '/keywords' },
  { key: 'mail', label: 'メール配信設定', note: 'お知らせの受け取り', href: '/mail' },
  { key: 'feedback', label: 'ご意見', note: '使いにくいところ', href: '/feedback' },
] as const;

export default function ProfileScreen() {
  const { user, signOut, deleteAccount } = useAuth();
  const board = useBoard();
  const stats = board.stats;
  const [invite, setInvite] = useState<{ url: string; invitedCount: number; activeCount: number; waitingCount: number } | null>(null);
  const [line, setLine] = useState<{ linked: boolean; enabled: boolean } | null>(null);
  const [notifications, setNotifications] = useState(false);
  const [busy, setBusy] = useState(false);
  const favorites = board.favoriteIds.map((id) => board.requests.find((item) => item.id === id)).filter((item) => item != null);

  useEffect(() => {
    inviteApi.load().then(setInvite).catch(() => undefined);
    lineApi.load().then((result) => setLine(result)).catch(() => undefined);
    hasRegisteredPushToken().then(setNotifications).catch(() => undefined);
  }, []);

  const rank = stats?.rank ?? 'SILVER';
  const invitesLeft = stats ? Math.max(0, stats.nextRankAt - stats.inviteCount) : 0;

  async function toggleNotifications(enabled: boolean) {
    setBusy(true);
    try {
      if (enabled) { await registerForPushNotifications(); setNotifications(true); }
      else { await unregisterPushNotifications(); setNotifications(false); }
    } catch (error) { Alert.alert('通知を設定できません', error instanceof Error ? error.message : '端末設定を確認してください。'); }
    finally { setBusy(false); }
  }

  function confirmDelete() {
    Alert.alert('アカウントを削除しますか？', 'プロフィール、投稿、オファー、登録した画像を削除します。元に戻せません。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '完全に削除', style: 'destructive', onPress: () => { setBusy(true); deleteAccount().catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')).finally(() => setBusy(false)); } },
    ]);
  }

  return (
    <Screen header>
      <PageHeading eyebrow="MY PAGE" title="マイページ" action={<Pressable onPress={signOut}><Text style={styles.link}>ログアウト</Text></Pressable>} />
      {stats && (
        <View style={[styles.rank, rankStyle(rank)]}>
          <Text style={[styles.rankBrand, { color: rankText(rank) }]}>{serviceName}</Text>
          <Text style={[styles.rankName, { color: rankText(rank) }]}>{rank}</Text>
          <Text style={[styles.rankMeta, { color: rankText(rank) }]}>{stats.memberNo > 0 ? `会員番号 ${memberNoLabel(stats.memberNo)}` : '会員番号 未発行'}</Text>
          <Text style={[styles.rankMeta, { color: rankText(rank) }]}>{stats.displayName || user?.displayName}</Text>
          <Text style={[styles.rankFoot, { color: rankText(rank) }]}>{stats.level >= rankNames.length ? '最高ランクです' : `あと${invitesLeft}人の招待でランクアップ`}</Text>
          <Text style={[styles.rankFoot, { color: rankText(rank) }]}>参加した仲間 {stats.inviteCount}人・オファー {stats.introCount}件</Text>
        </View>
      )}
      {!!stats && <Text style={styles.lead}>{levelFor(stats.inviteCount) >= rankNames.length ? '最高ランクです。' : `あと${Math.max(0, rankThresholds[levelFor(stats.inviteCount)] - stats.inviteCount)}人の仲間をご招待いただくと ${rankNames[levelFor(stats.inviteCount)] ?? ''} になります。`}</Text>}
      <View style={styles.perkRow}>{rankPerks.map((perk) => {
        const unlocked = stats ? levelFor(stats.inviteCount) >= perk.minLevel : false;
        return <Pressable key={perk.key} style={styles.perk} onPress={() => Alert.alert(perk.label, perk.detail)}><Text style={[styles.perkLabel, !unlocked && styles.perkLocked]}>{perk.label}</Text></Pressable>;
      })}</View>
      {line && <View style={styles.card}><Text style={styles.cardTitle}>LINE連携</Text><Text style={styles.lead}>{line.linked ? 'LINEと連携しています。' : line.enabled ? 'まだLINEとは連携していません。連携の開始は、Webにログインしたマイページから行えます。' : 'LINE連携は、いま受け付けていません。'}</Text>{line.linked && <Pressable onPress={() => lineApi.stopNotices().then(() => setLine({ ...line, linked: true })).catch((error) => Alert.alert('保存できませんでした', error instanceof Error ? error.message : ''))}><Text style={styles.link}>LINEのお知らせを止める</Text></Pressable>}</View>}
      <View style={styles.card}>
        <View style={styles.setting}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>関連する案件の通知</Text><Text style={styles.lead}>プロフィールで選んだ業種の新着だけ知らせます。</Text></View><Switch value={notifications} onValueChange={toggleNotifications} disabled={busy} /></View>
      </View>
      <Pressable style={styles.invite} onPress={() => invite && Share.share({ message: `${serviceName}に招待します。\n${invite.url}` })}>
        <Text style={styles.cardTitle}>仲間を招待する</Text>
        <Text style={styles.lead}>{invite ? `招待した人 ${invite.invitedCount}人・利用中 ${invite.activeCount}人・確認待ち ${invite.waitingCount}人` : '招待リンクを読み込んでいます。'}</Text>
        {!!invite && <Text style={styles.link}>リンクを共有する</Text>}
      </Pressable>
      <View style={styles.grid}>{tiles.map((tile) => (
        <Pressable key={tile.key} style={styles.tile} onPress={() => router.push(tile.href)}>
          <Text style={styles.tileTitle}>{tile.label}</Text>
          <Text style={styles.tileNote}>{tile.key === 'plan' && stats ? planLabel(stats.plan, stats.campaignPlan) : tile.note}</Text>
        </Pressable>
      ))}</View>
      <Text style={styles.section}>お気に入りした案件</Text>
      {favorites.length ? favorites.map((item) => <RequestCard key={item.id} item={item} favorite onOpen={() => { void board.rememberView(item.id); router.push({ pathname: '/request/[id]', params: { id: item.id } }); }} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />) : <EmptyState title="気になる案件を保存できます" text="カードのハートを押すと、ここにまとまります。" />}
      <Pressable onPress={() => Alert.alert('使い方', 'ホームでおすすめの案件を見ます。右上の「案件を探す」で、仕事を探すか人を探すかを選びます。気になる案件からオファーを送るか、プロフィールからメッセージを送れます。頼みたい仕事や、自社のサービスは「投稿」から出せます。')}><Text style={styles.link}>使い方をもう一度見る</Text></Pressable>
      <View style={styles.legal}>{['/terms', '/privacy', '/support'].map((path) => <Pressable key={path} onPress={() => WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}${path}`)}><Text style={styles.legalText}>{path === '/terms' ? '利用規約' : path === '/privacy' ? 'プライバシーポリシー' : 'サポート'}</Text></Pressable>)}</View>
      <Text style={styles.account}>{user?.email}</Text>
      <Pressable onPress={confirmDelete} disabled={busy}><Text style={styles.delete}>アカウントを削除</Text></Pressable>
    </Screen>
  );
}

function rankText(rank: string) { return rank === 'DIAMOND' ? '#EAF4FB' : rank === 'GOLD' ? '#7A5A12' : rank === 'PLATINUM' ? '#2F4A5E' : '#4E5B6B'; }
function rankStyle(rank: string) {
  if (rank === 'DIAMOND') return { backgroundColor: '#16222E' };
  if (rank === 'PLATINUM') return { backgroundColor: '#E8EFF5' };
  if (rank === 'GOLD') return { backgroundColor: '#FBF3DC' };
  return { backgroundColor: '#EEF1F6' };
}

const styles = StyleSheet.create({
  link: { color: AppColors.blue, fontSize: 14, fontWeight: '800' },
  rank: { padding: 18, gap: 4, borderRadius: 16 },
  rankBrand: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  rankName: { fontSize: 28, fontWeight: '800' },
  rankMeta: { fontSize: 14, fontWeight: '700' },
  rankFoot: { marginTop: 6, fontSize: 13 },
  lead: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
  perkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  perk: { width: '48%', minHeight: 44, padding: 8, justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, backgroundColor: '#fff' },
  perkLabel: { color: AppColors.ink, fontSize: 12, fontWeight: '700' },
  perkLocked: { color: '#8A97AA' },
  card: { padding: 14, gap: 6, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  cardTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  invite: { padding: 14, gap: 6, borderWidth: 1, borderColor: '#C9D8EE', borderRadius: 12, backgroundColor: '#F7FBFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48%', minHeight: 78, padding: 12, gap: 4, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  tileTitle: { color: AppColors.ink, fontSize: 15, fontWeight: '800' },
  tileNote: { color: AppColors.muted, fontSize: 12 },
  section: { color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legalText: { color: '#5C6B82', fontSize: 13 },
  account: { color: AppColors.muted, fontSize: 12 },
  delete: { color: '#9B3B2F', fontSize: 14, fontWeight: '700' },
});
