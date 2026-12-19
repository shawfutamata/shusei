import { useRef, useState } from 'react';
import { Pressable, type ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppColors } from '@/constants/app';
import { rankNames, rankPerks, rankThresholds } from '@/constants/rank-perks';
import type { MemberStats } from '@/lib/api';

export function RankPerksModal({ stats, initialLevel = stats.level, onClose }: {
  stats: Pick<MemberStats, 'rank' | 'level'>;
  initialLevel?: number;
  onClose: () => void;
}) {
  const { fontScale, width } = useWindowDimensions();
  const compactTabs = width / fontScale < 340;
  const [level, setLevel] = useState(() => Math.max(1, Math.min(rankNames.length, initialLevel)));
  const [openPerk, setOpenPerk] = useState('');
  const scrollRef = useRef<ScrollView>(null);
  const perk = rankPerks.find((item) => item.key === openPerk);
  const rank = rankNames[level - 1];
  const needed = perk ? rankNames[perk.minLevel - 1] : '';

  return (
    <BottomSheet title="ランクの特典" onClose={onClose} scrollRef={scrollRef}>
      <Text style={styles.body}>招待して参加した仲間の人数でランクが上がり、できることが増えます。一度上がったランクは下がりません。</Text>
      <View style={styles.highlight}>
        <Text style={styles.label}>あなたの現在の会員ランク</Text>
        <Text style={styles.current}>{stats.rank} 会員</Text>
        <Text style={styles.body}>下のランクを選ぶと、それぞれの特典を比較できます。</Text>
      </View>
      <View style={[styles.tabs, compactTabs && styles.wrap]} accessibilityRole="tablist" accessibilityLabel="比べたいランク">
        {rankNames.map((name, index) => {
          const selected = index + 1 === level;
          const mine = index + 1 === stats.level;
          const condition = index === 0 ? 'はじめから' : `招待${rankThresholds[index]}人`;
          return (
            <Pressable key={name} accessibilityRole="tab" accessibilityLabel={`${name}、${condition}${mine ? '、あなたのランク' : ''}`}
              aria-selected={selected} onPress={() => { setLevel(index + 1); setOpenPerk(''); }}
              style={[styles.tab, compactTabs && styles.half, selected && styles.selected]}>
              <Text style={styles.tabName}>{name}</Text>
              <Text style={styles.tabNote}>{condition}</Text>
              {mine && <Text style={styles.you}>あなたのランク</Text>}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.comparison} aria-live="polite">
        <Text style={styles.label}>比較中の特典</Text>
        <Text style={styles.rank}>{rank}</Text>
        <Text style={styles.body}>{level === 1 ? 'はじめからのランクです。追加の特典はGOLDから解放されます。' : `招待した仲間が${rankThresholds[level - 1]}人になると解放される特典です。`}</Text>
        <Text style={styles.body}>あなたは{stats.rank}会員です{level !== stats.level ? '（会員ランクは変わりません）' : ''}。</Text>
      </View>
      <View style={styles.grid}>
        {rankPerks.map((item) => {
          const expanded = openPerk === item.key;
          const status = item.soon ? '近日公開' : level >= item.minLevel ? 'このランクで解放' : `${rankNames[item.minLevel - 1]}で解放`;
          return (
            <Pressable key={item.key} style={[styles.tile, styles.half, expanded && styles.selected]}
              accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={`${item.label}、${status}`}
              onPress={() => setOpenPerk(expanded ? '' : item.key)}>
              <Text style={styles.tileName}>{item.label}</Text>
              <Text style={styles.tileNote}>{status}</Text>
            </Pressable>
          );
        })}
      </View>
      {perk && <View key={perk.key} style={styles.highlight} aria-live="polite"
        onLayout={({ nativeEvent }) => {
          // タイルが画面下端にあっても、新しく開いた説明まで表示する。
          scrollRef.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - 12), animated: false });
        }}>
        <Text style={styles.rank}>{perk.label}</Text>
        <Text style={styles.body}>{perk.detail}</Text>
        <Text style={styles.body}>{perk.soon ? '近日公開の特典です。' : level >= perk.minLevel ? 'このランクで解放されています。' : `${needed}（招待${rankThresholds[perk.minLevel - 1]}人）で解放されます。`}</Text>
      </View>}
      <Text style={styles.note}>招待リンクから会員登録した方が対象です。リンクを送るだけでは人数に含まれません。</Text>
      <Text style={styles.note}>特典の内容は変更・終了する場合があります。到達したランクは下がりません。</Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { color: '#3B526E', fontSize: 15, lineHeight: 23 },
  highlight: { padding: 14, gap: 5, borderRadius: 12, backgroundColor: AppColors.paleBlue },
  label: { color: '#204D83', fontSize: 14, fontWeight: '800' },
  current: { color: AppColors.blueDark, fontSize: 23, fontWeight: '900' },
  rank: { color: AppColors.ink, fontSize: 19, fontWeight: '900' },
  tabs: { flexDirection: 'row', gap: 4 },
  wrap: { flexWrap: 'wrap' },
  tab: { flex: 1, minWidth: 0, minHeight: 72, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: AppColors.line, backgroundColor: AppColors.white },
  half: { flexBasis: '47%', flexGrow: 1 },
  selected: { backgroundColor: AppColors.paleBlue, borderColor: AppColors.blueDark },
  tabName: { color: AppColors.ink, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  tabNote: { color: '#405570', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  you: { color: AppColors.blueDark, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  comparison: { gap: 4, paddingVertical: 12, borderTopWidth: 1, borderColor: AppColors.line },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { minHeight: 60, padding: 10, justifyContent: 'center', gap: 3, backgroundColor: AppColors.white, borderWidth: 1, borderColor: AppColors.line, borderRadius: 8 },
  tileName: { color: AppColors.ink, fontSize: 15, fontWeight: '800' },
  tileNote: { color: '#405570', fontSize: 13 },
  note: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
});
