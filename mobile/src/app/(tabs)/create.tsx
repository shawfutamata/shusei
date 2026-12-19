import { router } from 'expo-router';
import { Text } from 'react-native';
import { EmptyState, PageHeading, Screen } from '@/components/chrome';
import { RequestForm } from '@/components/request-form';
import { requestQuotaReached } from '@/lib/request-quota';
import { useBoard } from '@/lib/board-store';

export default function CreateScreen() {
  const board = useBoard();
  const limited = requestQuotaReached(board.stats);
  if (limited && board.stats) return (
    <Screen header>
      <PageHeading eyebrow="POST" title="こんな人を探しています" />
      <EmptyState title={`今月分の投稿は完了しています（月${board.stats.requestLimit}件まで）`} text="来月になると、また投稿できます。" />
    </Screen>
  );
  const photoLimit = (board.stats?.level ?? 1) >= 3 ? 5 : 1;
  return (
    <Screen header>
      <PageHeading eyebrow="POST" title="こんな人を探しています" />
      <Text style={{ color: '#4A5C76', fontSize: 14, lineHeight: 22 }}>ひとことで大丈夫です。「〇〇できる方いませんか」だけでも出せます。</Text>
      <RequestForm level={board.stats?.level ?? 1} photoLimit={photoLimit} onDone={() => { void board.refresh(); router.navigate('/(tabs)'); }} />
    </Screen>
  );
}
