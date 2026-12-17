import { router } from 'expo-router';
import { PageHeading, Screen } from '@/components/chrome';
import { RequestForm } from '@/components/request-form';
import { useBoard } from '@/lib/board-store';

export default function CreateScreen() {
  const board = useBoard();
  const photoLimit = (board.stats?.level ?? 1) >= 3 ? 5 : 1;
  return (
    <Screen header>
      <PageHeading eyebrow="POST" title="案件を投稿" />
      <RequestForm photoLimit={photoLimit} onDone={() => { void board.refresh(); router.navigate('/(tabs)'); }} />
    </Screen>
  );
}
