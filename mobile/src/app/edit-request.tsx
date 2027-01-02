import { membershipFeatures } from '@/lib/membership-plan';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { RequestForm, type RequestDraft } from '@/components/request-form';
import { requestApi, type MyRequest } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { workIntentFor } from '@/lib/board-view';

export default function EditRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const board = useBoard();
  const [attempt, setAttempt] = useState(0);
  const key = `${id}:${attempt}`;
  const [result, setResult] = useState<{ key: string; item: MyRequest | null; error: string } | null>(null);
  const current = result?.key === key ? result : null;
  const item = current?.item ?? null;
  const loading = !current;
  const error = current?.error ?? '';
  useEffect(() => {
    let alive = true;
    requestApi.mine().then((result) => { if (alive) setResult({ key, item: result.requests.find((request) => request.id === id) ?? null, error: '' }); })
      .catch((cause) => { if (alive) setResult({ key, item: null, error: cause instanceof Error ? cause.message : '案件を読み込めませんでした。' }); });
    return () => { alive = false; };
  }, [id, key]);
  const photoLimit = membershipFeatures({level:board.stats?.level??1,paid:board.stats?.paid??false}).photoLimit;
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
      {item ? <RequestForm initial={initial} requestId={item.id} level={board.stats?.level ?? 1} photoLimit={photoLimit} onDone={() => { void board.refresh(); router.back(); }} /> : loading ? <Text>読み込んでいます…</Text> : <><Text>{error || 'この案件は見つかりませんでした。'}</Text><PrimaryButton label="再試行" onPress={() => setAttempt((value) => value + 1)} /></>}
    </Screen>
  );
}
