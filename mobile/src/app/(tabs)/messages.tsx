import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, PageHeading, PrimaryButton, Screen } from '@/components/chrome';
import { Avatar } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { messageApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { shortDate } from '@/lib/board-view';

export default function MessagesScreen() {
  const board = useBoard();
  return (
    <Screen header>
      <PageHeading eyebrow="MESSAGES" title="個別メッセージ" />
      <Text style={styles.lead}>オファーと、会員へのメッセージが新しい順に並びます。</Text>
      {board.threads.length === 0 ? (
        <EmptyState title="やり取りはまだありません" text="オファーやメッセージを送ると、相手とのやり取りがここにまとまります。" action={<PrimaryButton label="案件を見る" onPress={() => router.push('/search')} />} />
      ) : board.threads.map((thread) => (
        <View key={thread.chatId} style={styles.row}>
          <Pressable onPress={() => router.push({ pathname: '/member/[id]', params: { id: thread.partnerId } })} accessibilityLabel={`${thread.partnerName}さんのプロフィール`}>
            <Avatar path={thread.partnerAvatarUrl} name={thread.partnerName} />
          </Pressable>
          <Pressable style={styles.main} onPress={() => router.push({ pathname: '/thread', params: { chat: thread.chatId, key: thread.key, name: thread.partnerName } })}>
            <Text style={styles.name}>{thread.partnerName}{thread.partnerCompany ? `　${thread.partnerCompany}` : ''}</Text>
            <Text style={styles.subject}>{thread.kind === 'dm' ? 'メッセージ' : `${thread.kind === 'ad' ? '広告' : '案件'}：${thread.title}`}</Text>
            <Text style={styles.body} numberOfLines={2}>{thread.locked ? 'スタンダードの会員向けの内容です' : thread.lastBody}</Text>
          </Pressable>
          <View style={styles.side}>
            <Text style={styles.when}>{shortDate(thread.lastAt)}</Text>
            {thread.unread > 0 && <Text style={styles.badge}>{thread.unread}</Text>}
            <Pressable onPress={() => Alert.alert('一覧から消しますか', '相手の画面には残ります。新しいメッセージが届くと、また表示されます。', [
              { text: 'やめる', style: 'cancel' },
              { text: '消す', style: 'destructive', onPress: () => messageApi.hide(thread.key).then((result) => board.replaceThreads(result.threads, result.unread)).catch((error) => Alert.alert('消せませんでした', error instanceof Error ? error.message : '')) },
            ])} accessibilityLabel="一覧から消す"><Text style={styles.hide}>×</Text></Pressable>
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  row: { paddingVertical: 12, flexDirection: 'row', gap: 10, borderBottomWidth: 1, borderBottomColor: AppColors.line },
  main: { flex: 1, gap: 3 },
  name: { color: AppColors.ink, fontSize: 15, fontWeight: '800' },
  subject: { color: AppColors.blueDark, fontSize: 12, fontWeight: '700' },
  body: { color: '#52637A', fontSize: 13, lineHeight: 19 },
  side: { alignItems: 'flex-end', gap: 8 },
  when: { color: '#8C98AA', fontSize: 11, fontWeight: '700' },
  badge: { minWidth: 22, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden', borderRadius: 11, backgroundColor: AppColors.accent, color: '#fff', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  hide: { color: '#8C98AA', fontSize: 22, lineHeight: 24 },
});
