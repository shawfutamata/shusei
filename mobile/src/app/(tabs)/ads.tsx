import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, PageHeading, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors } from '@/constants/app';
import { adApi, adHistoryApi, type AdSlot } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { adState, placementName } from '@/lib/board-view';
import { router } from 'expo-router';

export default function AdsScreen() {
  const board = useBoard();
  const [history, setHistory] = useState<AdSlot[] | null>(null);
  function load() { adHistoryApi.mine().then((result) => setHistory(result.ads)).catch(() => setHistory([])); }
  useEffect(() => { load(); }, []);
  const live = board.ads.filter((ad) => adState(ad).live);
  return (
    <Screen header>
      <PageHeading eyebrow="ADS" title="広告" />
      <Text style={styles.lead}>いま掲載されている広告と、ご自身の掲載です。掲載の申し込みと料金の確認は、アプリの中では行いません。</Text>
      <Text style={styles.heading}>掲載中</Text>
      {live.length ? live.map((ad) => (
        <Pressable key={ad.id} style={styles.card} onPress={() => { adApi.track({ clicks: [ad.id] }).catch(() => undefined); if (ad.linkUrl) Linking.openURL(ad.linkUrl).catch(() => undefined); }}>
          {!!ad.imageUrl && <RemoteImage path={ad.imageUrl} style={styles.image} alt="" />}
          <Text style={styles.meta}>PR　{placementName(ad.placement)}　{ad.memberCompany || ad.memberName}</Text>
          <Text style={styles.title}>{ad.title}</Text>
          {!!ad.description && <Text style={styles.body}>{ad.description}</Text>}
          {!ad.mine && <Pressable style={styles.offer} onPress={() => router.push({ pathname: '/offer', params: { adId: ad.id } })}><Text style={styles.offerText}>この広告にオファー</Text></Pressable>}
        </Pressable>
      )) : <EmptyState title="掲載中の広告はありません" text="広告が掲載されると、ホームと仕事の掲示板に表示されます。" />}
      <Text style={styles.heading}>自分の掲載</Text>
      {history === null ? <Text style={styles.lead}>読み込んでいます…</Text> : history.length ? history.map((ad) => {
        const state = adState(ad);
        return (
          <View key={ad.id} style={styles.card}>
            <Text style={styles.meta}>{state.label}　{placementName(ad.placement)}</Text>
            <Text style={styles.title}>{ad.title || '（内容が未入力）'}</Text>
            <Text style={styles.body}>{ad.startDate.replace(/-/g, '/')} 〜 {ad.endDate.replace(/-/g, '/')}　表示 {ad.viewCount}回　クリック {ad.clickCount}回</Text>
            {state.live && <Pressable onPress={() => Alert.alert('掲載を取り下げますか', '取り下げると、その場で出なくなります。元に戻せません。', [
              { text: 'やめる', style: 'cancel' },
              { text: '取り下げる', style: 'destructive', onPress: () => adHistoryApi.withdraw(ad.id).then(() => { load(); void board.refresh(); }).catch((error) => Alert.alert('取り下げられませんでした', error instanceof Error ? error.message : '')) },
            ])}><Text style={styles.danger}>掲載を取り下げる</Text></Pressable>}
          </View>
        );
      }) : <EmptyState title="まだ広告を出していません" text="ご自身の掲載があると、ここに記録が残ります。" />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  heading: { marginTop: 6, color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  card: { padding: 14, gap: 6, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  image: { width: '100%', aspectRatio: 3 / 2, borderRadius: 8, backgroundColor: '#E8EEF6' },
  meta: { color: AppColors.muted, fontSize: 12, fontWeight: '700' },
  title: { color: AppColors.ink, fontSize: 16, lineHeight: 23, fontWeight: '800' },
  body: { color: '#52637A', fontSize: 13, lineHeight: 20 },
  offer: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: AppColors.accentSoft },
  offerText: { color: AppColors.accentInk, fontWeight: '800' },
  danger: { color: '#9B3B2F', fontSize: 14, fontWeight: '800' },
});
