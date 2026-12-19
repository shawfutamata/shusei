import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, EmptyState, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { introductionApi, type MessageThread, type ReceivedIntroduction } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { offerThreadParams } from '@/lib/conversation-parity';

export default function OffersScreen() {
  const { threads } = useBoard();
  const [received, setReceived] = useState<ReceivedIntroduction[]>([]);
  const [sent, setSent] = useState<ReceivedIntroduction[]>([]);
  useEffect(() => { introductionApi.list().then((result) => { setReceived(result.introductions); setSent(result.sent); }).catch(() => undefined); }, []);
  return (
    <Screen>
      <BackBar title="オファーのやり取り" />
      <Text style={styles.lead}>届いたオファーと、あなたが出したオファーです。中身の会話はメッセージから開けます。</Text>
      <Text style={styles.section}>届いたオファー {received.length}件</Text>
      {received.length ? received.map((item) => <OfferRow key={item.id} item={item} threads={threads} incoming />) : <EmptyState title="届いたオファーはまだありません" text="案件や広告にオファーが届くと、ここに並びます。" />}
      <Text style={styles.section}>出したオファー {sent.length}件</Text>
      {sent.length ? sent.map((item) => <OfferRow key={`sent-${item.id}`} item={item} threads={threads} />) : <EmptyState title="出したオファーはまだありません" text="案件の「この人にオファーする」から送れます。" action={<Pressable onPress={() => router.push('/search')}><Text style={styles.link}>案件を探す</Text></Pressable>} />}
    </Screen>
  );
}

function OfferRow({ item, threads, incoming }: { item: ReceivedIntroduction; threads: MessageThread[]; incoming?: boolean }) {
  function openMessages() {
    const params = offerThreadParams(item, threads);
    if (params) router.push({ pathname: '/thread', params });
    else router.push('/(tabs)/messages');
  }
  return (
    <View style={styles.card}>
      <Text style={styles.kind}>{item.kind === 'self' ? 'オファー' : 'リファラル'}　{item.source === 'ad' ? '広告' : '案件'}</Text>
      {item.source === 'request' && !!item.requestId ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`案件「${item.requestTitle}」を開く`} style={styles.action}
          onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.requestId } })}>
          <Text style={[styles.title, styles.link]}>{item.requestTitle}</Text>
        </Pressable>
      ) : <Text style={styles.title}>{item.requestTitle}</Text>}
      {!item.locked && <Text style={styles.body}>{incoming ? `${item.introducerName}さん　${item.fitReason}` : `${item.personName}　${item.personCompany}`}</Text>}
      {item.locked ? <Text style={styles.body}>このオファーの内容は表示できません。</Text> : (
        <Pressable style={styles.action} accessibilityRole="button" onPress={openMessages}><Text style={styles.link}>メッセージで開く</Text></Pressable>
      )}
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
  action: { minHeight: 44, justifyContent: 'center' },
});
