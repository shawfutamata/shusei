import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { RankPerksModal } from '@/components/rank-perks-modal';
import { AppColors } from '@/constants/app';
import { inviteApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { rankNames, rankThresholds } from '@/constants/rank-perks';

export default function InviteScreen() {
  const { stats } = useBoard();
  const [invite, setInvite] = useState<{ code: string; url: string; invitedCount: number; activeCount: number; waitingCount: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [perksOpen, setPerksOpen] = useState(false);
  useEffect(() => { inviteApi.load().then(setInvite).catch(() => undefined); }, []);
  const level = stats?.level ?? 1;
  const next = rankNames[level] ?? '';
  async function copy() {
    if (!invite) return;
    await Clipboard.setStringAsync(invite.url);
    setCopied(true);
  }
  return (
    <Screen>
      <BackBar title="仲間を招待する" />
      <Text style={styles.kicker}>INVITE</Text>
      <Text style={styles.title}>仲間を招待する</Text>
      <Text style={styles.lead}>あなたの招待リンクから入会した方の人数でランクが上がります。ランクが上がると、案件に付けられる写真や動画、掲示板の絞り込みが増えます。</Text>
      {invite && <>
        <Pressable style={styles.link} onPress={copy}>
          <Text style={styles.url}>{invite.url.replace(/^https?:\/\//, '')}</Text>
          <Text style={styles.copy}>{copied ? 'コピーしました' : 'リンクをコピー'}</Text>
        </Pressable>
        <Text style={styles.kicker}>あなたの招待コード</Text>
        <Text style={styles.code}>{invite.code}</Text>
        <Text style={styles.lead}>このコードは招待リンクに含まれています。相手には招待リンクを送り、リンクから会員登録してもらってください。</Text>
        <View style={styles.stats}>
          <Stat label="招待した人" value={`${invite.invitedCount}人`} />
          <Stat label="利用中" value={`${invite.activeCount}人`} />
          <Stat label="いまのランク" value={stats?.rank ?? ''} />
        </View>
        {invite.waitingCount > 0 && <Text style={styles.lead}>{invite.waitingCount}人が、いまご利用を停止しています。</Text>}
        <Pressable onPress={() => Share.share({ message: `${invite.url}` })}><Text style={styles.share}>リンクを共有する</Text></Pressable>
      </>}
      {stats && <Text style={styles.lead}>{level >= rankNames.length ? `参加した仲間 ${stats.inviteCount}人。最高ランクです。` : `参加した仲間 ${stats.inviteCount}人。あと${Math.max(0, stats.nextRankAt - stats.inviteCount)}人で ${next} です。`}</Text>}
      {stats && <>
        <Text style={styles.sectionTitle} accessibilityRole="header">ランク到達一覧</Text>
        <View>
          {rankNames.map((name, index) => (
            <View key={name} style={styles.rankRow}>
              <Text style={styles.rank}>{name}</Text>
              <Text style={styles.rankStatus}>{index === 0 ? 'はじめから' : `招待${rankThresholds[index]}人`}{level === index + 1 ? '・現在のランク' : level > index + 1 ? '・到達済み' : ''}</Text>
            </View>
          ))}
        </View>
        <PrimaryButton label="ランク特典を詳しく見る" onPress={() => setPerksOpen(true)} />
        {perksOpen && <RankPerksModal stats={stats} initialLevel={Math.min(level + 1, rankNames.length)} onClose={() => setPerksOpen(false)} />}
      </>}
      <Text style={styles.note}>ランクの特典は、予告なく内容の変更または終了をすることがあります。</Text>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <View style={styles.stat}><Text style={styles.kicker}>{label}</Text><Text style={styles.statValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  kicker: { color: AppColors.blue, fontSize: 11, fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 24, fontWeight: '900' },
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  link: { padding: 14, gap: 6, borderRadius: 12, backgroundColor: '#F4F8FF' },
  url: { color: AppColors.ink, fontWeight: '800' },
  copy: { color: AppColors.blue, fontWeight: '900' },
  code: { color: AppColors.ink, fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: '#fff' },
  statValue: { marginTop: 4, color: AppColors.ink, fontSize: 16, fontWeight: '900' },
  share: { color: AppColors.blue, fontSize: 15, fontWeight: '800' },
  sectionTitle: { color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  rankRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: AppColors.line },
  rank: { color: AppColors.ink, fontSize: 15, fontWeight: '900' },
  rankStatus: { color: '#405570', fontSize: 14 },
  note: { color: '#7B8CA4', fontSize: 12, lineHeight: 18 },
});
