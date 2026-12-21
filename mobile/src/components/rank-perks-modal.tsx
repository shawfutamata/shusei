import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Pressable, type ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppColors } from '@/constants/app';
import { rankNames, rankPerks, rankThresholds } from '@/constants/rank-perks';
import type { MemberStats } from '@/lib/api';

const rankDotColors: readonly [readonly [string, string], readonly [string, string], readonly [string, string], readonly [string, string]] = [
  ['#FBFCFE', '#DBE2EC'], ['#FFF6DA', '#E9C86A'], ['#F2F5F8', '#AAB6C4'], ['#7FD6EA', '#0E7490'],
];
const rankDotBorders = ['#B9C4D2', '#D8B451', '#8F9DAD', '#0E7490'] as const;
const perkIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  extend: 'timer-outline',
  longtext: 'document-text-outline',
  industries: 'grid-outline',
  photos: 'images-outline',
  video: 'videocam-outline',
  budget: 'options-outline',
};

export function RankPerksModal({ stats, initialLevel = stats.level, onClose }: {
  stats: Pick<MemberStats, 'rank' | 'level'>;
  initialLevel?: number;
  onClose: () => void;
}) {
  const { fontScale, width } = useWindowDimensions();
  const availableWidth = Math.min(width, 620) / fontScale;
  const compactTabs = availableWidth < 340;
  const perkWidth = availableWidth < 285 ? '47%' : availableWidth < 375 ? '31%' : '23%';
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
        <View style={styles.rankLine}>
          <Text style={styles.current}>{stats.rank}</Text>
          <Text style={styles.membershipUnit}>会員</Text>
        </View>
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
              <LinearGradient colors={rankDotColors[index] ?? rankDotColors[0]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={[styles.rankDot, { borderColor: rankDotBorders[index] }]} accessibilityElementsHidden />
              <Text style={styles.tabName}>{name}</Text>
              <Text style={styles.tabNote}>{condition}</Text>
              <View style={styles.membershipMarker}>{mine && <Text style={styles.you}>あなたのランク</Text>}</View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.comparison} aria-live="polite">
        <View style={styles.rankLine}>
          <Text style={styles.label}>比較中の特典</Text>
          <Text style={styles.rank}>{rank}</Text>
        </View>
        <Text style={styles.body}>{level === 1 ? 'はじめからのランクです。追加の特典はGOLDから解放されます。' : `招待した仲間が${rankThresholds[level - 1]}人になると解放される特典です。`}</Text>
        <Text style={styles.reminder}>あなたは{stats.rank}会員です{level !== stats.level ? '（会員ランクは変わりません）' : ''}。</Text>
      </View>
      <View style={styles.grid}>
        {rankPerks.map((item) => {
          const expanded = openPerk === item.key;
          const unlocked = !item.soon && level >= item.minLevel;
          const requiredRank = rankNames[item.minLevel - 1];
          const status = item.soon ? '近日公開' : unlocked ? 'このランクで解放' : `${requiredRank}で解放`;
          return (
            <Pressable key={item.key} style={[styles.tile, { width: perkWidth }]}
              accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={`${item.label}、${status}`}
              onPress={() => setOpenPerk(expanded ? '' : item.key)}>
              <View style={[styles.perkBadge, !unlocked && styles.perkBadgeLocked, expanded && styles.perkBadgeSelected]}>
                <Ionicons name={perkIcons[item.key] ?? 'ribbon-outline'} size={25} color={unlocked ? AppColors.blueDark : '#616B78'} accessible={false} />
              </View>
              <View style={styles.perkStatusRow}>{!unlocked && (
                <Text style={[styles.perkStatus, item.soon && styles.perkStatusSoon]}>{item.soon ? '近日公開' : requiredRank}</Text>
              )}</View>
              <Text style={[styles.tileName, !unlocked && styles.tileNameLocked]}>{item.label}</Text>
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
  label: { color: '#204D83', fontSize: 13, fontWeight: '800' },
  rankLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  current: { color: AppColors.blueDark, fontSize: 24, fontWeight: '900' },
  membershipUnit: { color: AppColors.blueDark, fontSize: 15, fontWeight: '700' },
  rank: { color: AppColors.blueDark, fontSize: 20, fontWeight: '900' },
  tabs: { flexDirection: 'row', gap: 4 },
  wrap: { flexWrap: 'wrap' },
  tab: { flex: 1, minWidth: 0, minHeight: 72, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 2, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: 'transparent', gap: 3 },
  half: { flexBasis: '47%', flexGrow: 1 },
  selected: { backgroundColor: AppColors.paleBlue, borderColor: '#BFDAF7' },
  rankDot: { width: 14, height: 14, borderWidth: 1, borderRadius: 7, overflow: 'hidden' },
  tabName: { color: AppColors.ink, fontSize: 11, fontWeight: '900', textAlign: 'center' },
  tabNote: { color: '#405570', fontSize: 11, textAlign: 'center' },
  membershipMarker: { minHeight: 16, justifyContent: 'center' },
  you: { color: AppColors.blueDark, fontSize: 10, fontWeight: '800', textAlign: 'center',
    paddingHorizontal: 3, borderRadius: 8, overflow: 'hidden', backgroundColor: '#DAEBFF' },
  comparison: { gap: 5, padding: 12, borderRadius: 12, backgroundColor: '#F4F8FE' },
  reminder: { color: '#204D83', fontSize: 13, lineHeight: 20, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 5, rowGap: 13 },
  tile: { alignItems: 'center', minHeight: 90, paddingVertical: 2, gap: 3 },
  perkBadge: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: '#CFE0FB',
    backgroundColor: '#EAF3FF', alignItems: 'center', justifyContent: 'center' },
  perkBadgeLocked: { borderStyle: 'dashed', borderColor: '#A8AFB9', backgroundColor: '#F1F3F5' },
  perkBadgeSelected: { borderWidth: 2, borderStyle: 'solid', borderColor: AppColors.blue },
  perkStatusRow: { minHeight: 16, justifyContent: 'center' },
  perkStatus: { paddingHorizontal: 4, paddingVertical: 1, fontSize: 9, textAlign: 'center', fontWeight: '800', color: '#fff',
    backgroundColor: '#59677D', borderRadius: 8, overflow: 'hidden' },
  perkStatusSoon: { backgroundColor: AppColors.blueDark },
  tileName: { alignSelf: 'stretch', color: AppColors.ink, fontSize: 12, lineHeight: 18, fontWeight: '800', textAlign: 'center' },
  tileNameLocked: { color: '#5F6B7A' },
  note: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
});
