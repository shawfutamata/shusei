import { StyleSheet, Text } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { useBoard } from '@/lib/board-store';
import { planLabel } from '@/lib/board-view';

export default function PlanScreen() {
  const { stats } = useBoard();
  const limit = !stats || stats.requestLimit < 0 ? '制限なし' : `月${stats.requestLimit}件まで`;
  return (
    <Screen>
      <BackBar title="プラン" />
      <Text style={styles.lead}>現在の利用状況と、今月の投稿件数を確認できます。</Text>
      {stats && <>
        <Text style={styles.name}>{planLabel(stats.plan, stats.campaignPlan)}</Text>
        {stats.campaignPlan && !!stats.campaignUntil && <Text style={styles.lead}>{stats.campaignUntil.replace(/-/g, '/')} まで、スタンダードの機能を利用できます。</Text>}
        <Text style={styles.lead}>今月の投稿 {stats.requestsThisMonth}件（{limit}）</Text>
        {!!stats.planPeriodEnd && !stats.campaignPlan && stats.plan !== 'free' && <Text style={styles.lead}>{stats.planPeriodEnd.replace(/-/g, '/')} まで利用できます。</Text>}
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 15, lineHeight: 24 },
  name: { color: AppColors.ink, fontSize: 28, fontWeight: '800' },
});
