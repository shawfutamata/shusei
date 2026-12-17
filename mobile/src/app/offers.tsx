import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, EmptyState, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { introductionApi, type ReceivedIntroduction } from '@/lib/api';

export default function OffersScreen() {
  const [received, setReceived] = useState<ReceivedIntroduction[]>([]);
  const [sent, setSent] = useState<ReceivedIntroduction[]>([]);
  useEffect(() => { introductionApi.list().then((result) => { setReceived(result.introductions); setSent(result.sent); }).catch(() => undefined); }, []);
  return (
    <Screen>
      <BackBar title="オファーのやり取り" />
      <Text style={styles.lead}>届いたオファーと、あなたが出したオファーです。中身の会話はメッセージから開けます。</Text>
      <Text style={styles.section}>届いたオファー {received.length}件</Text>
      {received.length ? received.map((item) => <OfferRow key={item.id} item={item} incoming />) : <EmptyState title="届いたオファーはまだありません" text="案件や広告にオファーが届くと、ここに並びます。" />}
      <Text style={styles.section}>出したオファー {sent.length}件</Text>
      {sent.length ? sent.map((item) => <OfferRow key={`sent-${item.id}`} item={item} />) : <EmptyState title="出したオファーはまだありません" text="案件の「この人にオファーする」から送れます。" action={<Pressable onPress={() => router.push('/search')}><Text style={styles.link}>案件を探す</Text></Pressable>} />}
    </Screen>
  );
}

function OfferRow({ item, incoming }: { item: ReceivedIntroduction; incoming?: boolean }) {
  return (
    <View style={styles.card}>
      <Text style={styles.kind}>{item.locked ? 'スタンダードの会員向け' : item.kind === 'self' ? 'オファー' : 'リファラル'}　{item.source === 'ad' ? '広告' : '案件'}</Text>
      <Text style={styles.title}>{item.requestTitle}</Text>
      {!item.locked && <Text style={styles.body}>{incoming ? `${item.introducerName}さん　${item.fitReason}` : `${item.personName}　${item.personCompany}`}</Text>}
      <Pressable onPress={() => router.push('/(tabs)/messages')}><Text style={styles.link}>メッセージで開く</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  section: { color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  card: { padding: 14, gap: 6, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  kind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  body: { color: '#40506A', fontSize: 14, lineHeight: 21 },
  link: { color: AppColors.blue, fontWeight: '800' },
});
