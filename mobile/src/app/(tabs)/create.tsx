import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { EmptyState, PageHeading, PrimaryButton, Screen } from '@/components/chrome';
import { RequestForm } from '@/components/request-form';
import { requestQuotaReached } from '@/lib/request-quota';
import { useBoard } from '@/lib/board-store';
import { apiBaseUrl, draftApi, safetyApi } from '@/lib/api';
import type { RequestDraft } from '@/components/request-form';
import { workIntentFor } from '@/lib/board-view';
import { serviceUrl } from '@/constants/brand';

export default function CreateScreen() {
  const board = useBoard();
  const limited = requestQuotaReached(board.stats);
  const photoLimit = (board.stats?.level ?? 1) >= 3 ? 5 : 1;
  const [agreedNow, setAgreedNow] = useState(false);
  const agreed = agreedNow || Boolean(board.stats?.termsAgreedAt);
  const [agreeChecked, setAgreeChecked] = useState(false);
  const [agreeError, setAgreeError] = useState('');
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
  if (!agreed) return (
    <Screen header>
      <PageHeading eyebrow="POST" title="利用規約への同意" />
      <Text style={{ color: '#4A5C76', fontSize: 15, lineHeight: 23 }}>投稿の前に、利用規約と禁止事項を確認してください。</Text>
      <Text style={{ color: '#17233c', fontSize: 15, lineHeight: 24 }}>・法令や公序良俗に反する投稿はできません。{'\n'}・宗教・ネットワークビジネスへの勧誘、外部コミュニティへの誘導は禁止です。{'\n'}・ほかの会員を威圧したり、不快にさせたりする行為は禁止です。{'\n'}・他人になりすますこと、本人の同意なく個人情報を載せることは禁止です。</Text>
      <Pressable onPress={() => WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}/terms`)}><Text style={{ color: '#0F5FC4', fontWeight: '800' }}>利用規約を読む</Text></Pressable>
      <Pressable onPress={() => setAgreeChecked((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: agreeChecked }}>
        <Text style={{ color: '#17233c', fontSize: 16, fontWeight: '700' }}>{agreeChecked ? '☑' : '☐'} 利用規約と禁止事項に同意します</Text>
      </Pressable>
      {!!agreeError && <Text style={{ color: '#9B3B2F' }}>{agreeError}</Text>}
      <PrimaryButton label="同意して投稿へ進む" disabled={!agreeChecked} onPress={() => { void safetyApi.agreeTerms().then(() => { setAgreedNow(true); void board.refresh(); }).catch((cause) => setAgreeError(cause instanceof Error ? cause.message : '同意を保存できませんでした。')); }} />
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
