import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, EmptyState, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { adHistoryApi, requestApi, type AdSlot, type MyRequest } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { adState, placementName, workIntentLabel } from '@/lib/board-view';
import { isUnlimitedListingDeadline, listingDeadlineLabel } from '@/lib/listing-deadline';

export default function PostsScreen() {
  const board = useBoard();
  const [kind, setKind] = useState<'request' | 'ad'>('request');
  const [requests, setRequests] = useState<MyRequest[]>([]);
  const [ads, setAds] = useState<AdSlot[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  function load() {
    requestApi.mine().then((result) => setRequests(result.requests)).catch(() => setRequests([]));
    adHistoryApi.mine().then((result) => setAds(result.ads)).catch(() => setAds([]));
  }
  useEffect(() => { load(); }, []);
  const today = new Date().toISOString().slice(0, 10);
  const openCount = requests.filter((item) => item.status !== 'closed' && (isUnlimitedListingDeadline(item.deadline) || item.deadline >= today)).length;
  const shown = useMemo(() => requests.filter((item) => filter === 'all' || (filter === 'open') === (item.status !== 'closed' && (isUnlimitedListingDeadline(item.deadline) || item.deadline >= today))), [filter, requests, today]);
  function confirmRemove(id: string) {
    Alert.alert('削除しますか', 'オファーとやり取りも消えます。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { requestApi.remove(id).then(() => { load(); void board.refresh(); }).catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')); } },
    ]);
  }
  function withdraw(id: string) {
    Alert.alert('掲載を取り下げますか', '取り下げると、その場で出なくなります。', [
      { text: 'やめる', style: 'cancel' },
      { text: '取り下げる', style: 'destructive', onPress: () => {
        void adHistoryApi.withdraw(id).then(() => { load(); void board.refresh(); })
          .catch((error) => Alert.alert('取り下げられませんでした', error instanceof Error ? error.message : ''));
      } },
    ]);
  }
  return (
    <Screen>
      <BackBar title="自分の投稿" />
      <Text style={styles.lead}>掲示板への投稿と、広告とを切り替えて見られます。</Text>
      <View style={styles.row}>
        <Tab label={`掲示板への投稿 ${requests.length}`} selected={kind === 'request'} onPress={() => setKind('request')} />
        <Tab label={`広告 ${ads?.length ?? ''}`} selected={kind === 'ad'} onPress={() => setKind('ad')} />
      </View>
      {kind === 'request' ? <>
        <Text style={styles.meta}>投稿 {requests.length}件　募集中 {openCount}件　届いたオファー {requests.reduce((sum, item) => sum + item.introCount, 0)}件</Text>
        <View style={styles.row}>
          {([['all', 'すべて'], ['open', '募集中'], ['closed', '終わった募集']] as const).map(([key, label]) => <Tab key={key} label={label} selected={filter === key} onPress={() => setFilter(key)} />)}
        </View>
        {shown.length ? shown.map((item) => (
          <View key={item.id} style={styles.card}>
            <Pressable accessibilityRole="link" style={styles.requestLink} onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}>
            <Text style={styles.meta}>{postState(item, today)}　{item.createdAt.slice(0, 10).replace(/-/g, '/')}</Text>
            <Text style={styles.kind}>{workIntentLabel(item.workIntent)}</Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.meta}>期限 {listingDeadlineLabel(item.deadline)}　オファー {item.offerCount}件　リファラル {item.referralCount}件{item.imageCount ? `　写真 ${item.imageCount}枚` : ''}{item.hasVideo ? '　動画あり' : ''}</Text>
            <Text style={styles.link}>案件の詳細を見る ›</Text>
            </Pressable>
            <View style={styles.actions}>
              <Pressable onPress={() => router.push({ pathname: '/edit-request', params: { id: item.id } })}><Text style={styles.link}>編集する</Text></Pressable>
              <Pressable onPress={() => confirmRemove(item.id)}><Text style={styles.danger}>削除する</Text></Pressable>
            </View>
          </View>
        )) : <EmptyState title={requests.length ? 'この条件に当てはまる投稿はありません' : 'まだ投稿がありません'} text="下の投稿から、探している人を書いてみてください。" />}
      </> : ads === null ? <Text style={styles.lead}>読み込んでいます…</Text> : ads.length ? ads.map((ad) => {
        const state = adState(ad);
        return (
          <View key={ad.id} style={styles.card}>
            <Text style={styles.meta}>{state.label}　{placementName(ad.placement)}</Text>
            <Text style={styles.title}>{ad.title || '（内容が未入力）'}</Text>
            <Text style={styles.meta}>{ad.startDate} 〜 {ad.endDate}　表示 {ad.viewCount}回　クリック {ad.clickCount}回</Text>
            {state.live && <Pressable onPress={() => withdraw(ad.id)}><Text style={styles.danger}>掲載を取り下げる</Text></Pressable>}
          </View>
        );
      }) : <EmptyState title="まだ広告を出していません" text="ご自身の掲載は、ここに残ります。" />}
    </Screen>
  );
}

function postState(item: MyRequest, today: string) {
  if (item.status === 'closed') return '募集終了';
  if (!isUnlimitedListingDeadline(item.deadline) && item.deadline < today) return '期限切れ';
  return '募集中';
}

function Tab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={[styles.tab, selected && styles.tabOn]} onPress={onPress}><Text style={[styles.tabText, selected && styles.tabTextOn]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 20, backgroundColor: '#fff' },
  tabOn: { borderColor: AppColors.blue, backgroundColor: AppColors.blue },
  tabText: { color: '#66758C', fontSize: 13, fontWeight: '700' },
  tabTextOn: { color: '#fff' },
  card: { padding: 14, gap: 6, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  meta: { color: AppColors.muted, fontSize: 12 },
  kind: { color: AppColors.blueDark, fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  requestLink: { gap: 6, minHeight: 48 },
  actions: { flexDirection: 'row', gap: 16 },
  link: { color: AppColors.blue, fontWeight: '800' },
  danger: { color: '#9B3B2F', fontWeight: '800' },
});
