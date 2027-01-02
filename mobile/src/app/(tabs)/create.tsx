import { membershipFeatures } from '@/lib/membership-plan';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { EmptyState, PageHeading, Screen } from '@/components/chrome';
import { RequestForm } from '@/components/request-form';
import { requestQuotaReached } from '@/lib/request-quota';
import { useBoard } from '@/lib/board-store';
import { draftApi } from '@/lib/api';
import type { RequestDraft } from '@/components/request-form';
import { workIntentFor } from '@/lib/board-view';

export default function CreateScreen() {
  const board = useBoard();
  const limited = requestQuotaReached(board.stats);
  const photoLimit = membershipFeatures({level:board.stats?.level??1,paid:board.stats?.paid??false}).photoLimit;
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  const [draftInitial, setDraftInitial] = useState<Partial<RequestDraft> | undefined>();
  useEffect(() => {
    if (!draftId) return;
    draftApi.list('request').then((result) => {
      const found = result.drafts.find((item) => item.id === draftId);
      if (!found) return;
      const payload = found.payload;
      setDraftInitial({
        intent: workIntentFor(payload.intent),
        title: String(payload.title ?? ''),
        description: String(payload.description ?? ''),
        budgetBand: String(payload.budgetBand ?? ''),
        budgetLabel: String(payload.budgetLabel ?? ''),
        area: String(payload.area ?? ''),
        industryTags: Array.isArray(payload.industryTags) ? payload.industryTags.filter((item): item is string => typeof item === 'string') : [],
        keywords: Array.isArray(payload.keywords) ? payload.keywords.filter((item): item is string => typeof item === 'string') : [],
        deadline: String(payload.deadline ?? ''),
      });
    }).catch(() => undefined);
  }, [draftId]);
  if (limited && board.stats) return (
    <Screen header>
      <PageHeading eyebrow="POST" title="こんな人を探しています" />
      <EmptyState title={`今月分の投稿は完了しています（月${board.stats.requestLimit}件まで）`} text="来月になると、また投稿できます。" />
    </Screen>
  );
  return (
    <Screen header>
      <PageHeading eyebrow="POST" title="こんな人を探しています" />
      <Text style={{ color: '#4A5C76', fontSize: 14, lineHeight: 22 }}>ひとことで大丈夫です。「〇〇できる方いませんか」だけでも出せます。</Text>
      <RequestForm key={`${draftId || 'new'}-${draftInitial ? 'ready' : 'blank'}`} initial={draftInitial} draftId={typeof draftId === 'string' ? draftId : undefined} level={board.stats?.level ?? 1} photoLimit={photoLimit} onDone={() => { void board.refresh(); router.navigate('/(tabs)'); }} />
    </Screen>
  );
}
