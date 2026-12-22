import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { RequestForm, type RequestDraft } from '@/components/request-form';
import { requestApi, type MyRequest } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { workIntentFor } from '@/lib/board-view';

export default function EditRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const board = useBoard();
  const [item, setItem] = useState<MyRequest | null>(null);
  useEffect(() => { requestApi.mine().then((result) => setItem(result.requests.find((request) => request.id === id) ?? null)).catch(() => setItem(null)); }, [id]);
  const photoLimit = (board.stats?.level ?? 1) >= 3 ? 5 : 1;
  const initial: Partial<RequestDraft> | undefined = item ? {
    intent: workIntentFor(item.workIntent),
    title: item.title,
    description: item.description,
    budgetBand: item.budgetBand,
    budgetLabel: item.budgetLabel,
    area: item.area,
    industryTags: item.industryTags,
    keywords: item.keywords ?? [],
    deadline: item.deadline,
    status: item.status === 'closed' ? 'closed' : 'open',
  } : undefined;
  return (
    <Screen>
      <BackBar title="案件を編集" />
      {item ? <RequestForm initial={initial} requestId={item.id} level={board.stats?.level ?? 1} photoLimit={photoLimit} onDone={() => { void board.refresh(); router.back(); }} /> : <Text>読み込んでいます…</Text>}
    </Screen>
  );
}
