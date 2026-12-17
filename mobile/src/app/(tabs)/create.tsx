import { router } from 'expo-router';
import { Text } from 'react-native';
import { PageHeading, Screen } from '@/components/chrome';
import { RequestForm } from '@/components/request-form';
import { useBoard } from '@/lib/board-store';

export default function CreateScreen() {
  const board = useBoard();
  const photoLimit = (board.stats?.level ?? 1) >= 3 ? 5 : 1;
  return (
    <Screen header>
      <PageHeading eyebrow="POST" title="こんな人を探しています" />
      <Text style={{ color: '#4A5C76', fontSize: 14, lineHeight: 22 }}>ひとことで大丈夫です。「〇〇できる方いませんか」だけでも出せます。</Text>
      <RequestForm level={board.stats?.level ?? 1} photoLimit={photoLimit} onDone={() => { void board.refresh(); router.navigate('/(tabs)'); }} />
    </Screen>
  );
}
