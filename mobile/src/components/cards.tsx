import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { RemoteImage } from '@/components/remote-image';
import { AppColors, industryGroups } from '@/constants/app';
import { serviceName } from '@/constants/brand';
import { getIndustryGroup } from '@/constants/industries';
import type { BoardRequest } from '@/lib/api';
import { budgetText, daysLeft, isNewPost, isOpenRequest, workIntentFor, workIntentOptions } from '@/lib/board-view';

export function AdBannerView({ title, description, imageUrl, by }: { title: string; description: string; imageUrl: string; by: string }) {
  return (
    <View style={styles.banner}>
      {imageUrl ? <RemoteImage path={imageUrl} style={StyleSheet.absoluteFill} alt="" /> : null}
      <View style={[styles.bannerShade, !imageUrl && styles.bannerShadePlain]} />
      <View style={styles.bannerTag}><Text style={styles.bannerTagText}>PR</Text><Text style={styles.bannerBy} numberOfLines={1}>{by}</Text></View>
      <View style={styles.bannerCopy}>
        <Text style={styles.bannerTitle} numberOfLines={3}>{title || 'こんな人を探しています'}</Text>
        {!!description && <Text style={styles.bannerText} numberOfLines={2}>{description}</Text>}
      </View>
    </View>
  );
}

export function HomeRequestCard({ item, favorite, onOpen, onFavorite }: { item: BoardRequest; favorite: boolean; onOpen: () => void; onFavorite: () => void }) {
  const intent = workIntentOptions[workIntentFor(item.workIntent)];
  const industry = item.industryTags[0] || 'その他';
  const groupName = getIndustryGroup(industry)?.name ?? 'その他';
  const icon = industryGroups.find(([name]) => name === groupName)?.[1] ?? 'ellipsis-horizontal';
  return (
    <View style={styles.homeCard}>
      <Pressable style={[styles.homeHeart, favorite && styles.homeHeartOn]} onPress={onFavorite} accessibilityLabel={favorite ? 'お気に入りから外す' : 'お気に入りに保存'}>
        <Text style={{ color: favorite ? '#EF4F72' : '#A6B0BF', fontSize: 16 }}>♥</Text>
      </Pressable>
      <Pressable onPress={onOpen} accessibilityRole="button">
        <View style={styles.homeCover}>
          {item.thumbUrl
            ? <RemoteImage path={item.thumbUrl} style={styles.homePhoto} alt="" />
            : <View style={styles.homeFallback}><Ionicons name={icon} size={28} color="#0F5FC4" /><Text style={styles.homeIndustryLabel}>{industry}</Text></View>}
        </View>
        <View style={styles.homeCopy}>
          <Text style={styles.homeMeta} numberOfLines={1}>
            <Text style={[styles.kind, intent.tone === 'project' ? styles.kindProject : styles.kindCollab]}>{intent.label}</Text>
            {isNewPost(item.createdAt) && isOpenRequest(item) ? <Text style={styles.kindNew}> NEW</Text> : null}
            <Text style={styles.homeDays}>{` あと${daysLeft(item.deadline)}日`}</Text>
          </Text>
          <Text style={styles.homeTitle} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.homeBudget} numberOfLines={1}>{budgetText(item)}</Text>
          <Text style={styles.homeAuthor} numberOfLines={1}>{item.authorName}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const rankTheme = {
  SILVER: { colors: ['#FBFCFF', '#DFE4EC'] as const, ink: '#4E5B6B', muted: '#78859A', line: 'rgba(78,91,107,0.26)' },
  GOLD: { colors: ['#FFFAEC', '#F0E0B6'] as const, ink: '#7A5A12', muted: '#9C8140', line: 'rgba(122,90,18,0.28)' },
  PLATINUM: { colors: ['#F7FBFD', '#D5E2EA'] as const, ink: '#2F4A5E', muted: '#5C7488', line: 'rgba(47,74,94,0.26)' },
  DIAMOND: { colors: ['#20303F', '#0D151D'] as const, ink: '#EAF4FB', muted: '#A9BECE', line: 'rgba(220,238,250,0.34)' },
};

export function RankCard({ rank, memberNo, name, onPress }: { rank: string; memberNo: string; name: string; onPress: () => void }) {
  const theme = rankTheme[rank as keyof typeof rankTheme] ?? rankTheme.SILVER;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${rank}会員ランクカード。特典を見る`}>
      <LinearGradient colors={theme.colors} style={[styles.rank, { borderColor: theme.line }]}>
        <View style={[styles.rankInset, { borderColor: theme.line }]} />
        <View style={styles.rankTop}>
          <Svg width={17} height={14} viewBox="0 0 17 14"><Path d="M1 12.5 3.2 4.2 6.4 8.2 8.5 1.5 10.6 8.2 13.8 4.2 16 12.5Z" fill={theme.ink} /></Svg>
          <Text style={[styles.rankBrand, { color: theme.ink }]}>{serviceName}</Text>
        </View>
        <Text style={[styles.rankMore, { color: theme.muted }]}>特典を見る ›</Text>
        <View style={styles.crestRow}>
          <Svg width={28} height={40} viewBox="0 0 28 40"><Path d="M22 4c-6 2-10 8-12 16 6-2 10-8 12-16Zm-2 8c-5 3-8 8-9 14 5-1 8-6 9-14Z" fill={theme.ink} opacity={0.78} /></Svg>
          <Svg width={42} height={44} viewBox="0 0 42 44"><Path d="M21 2 25 12h10l-8 6 3 11-9-6-9 6 3-11-8-6h10Z" fill={theme.ink} /></Svg>
          <Svg width={28} height={40} viewBox="0 0 28 40" style={{ transform: [{ scaleX: -1 }] }}><Path d="M22 4c-6 2-10 8-12 16 6-2 10-8 12-16Zm-2 8c-5 3-8 8-9 14 5-1 8-6 9-14Z" fill={theme.ink} opacity={0.78} /></Svg>
        </View>
        <Text style={[styles.rankTitle, { color: theme.ink }]}>{rank}</Text>
        <Text style={[styles.rankSub, { color: theme.muted }]}>MEMBER</Text>
        <View style={[styles.rankFoot, { borderTopColor: theme.line }]}>
          {!!memberNo && <View><Text style={[styles.rankLabel, { color: theme.muted }]}>会員番号</Text><Text style={[styles.rankValue, { color: theme.ink }]}>{memberNo}</Text></View>}
          <View style={{ flex: 1, alignItems: 'flex-end' }}><Text style={[styles.rankLabel, { color: theme.muted }]}>会員名</Text><Text style={[styles.rankValue, { color: theme.ink }]} numberOfLines={1}>{name}</Text></View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { width: '100%', aspectRatio: 3 / 2, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: 16, backgroundColor: '#0B4A9E' },
  bannerShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,22,45,0.28)' },
  bannerShadePlain: { backgroundColor: 'transparent' },
  bannerTag: { position: 'absolute', left: 11, top: 11, maxWidth: '80%', paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 99, backgroundColor: 'rgba(11,32,66,0.72)' },
  bannerTagText: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  bannerBy: { flexShrink: 1, color: '#fff', fontSize: 10, fontWeight: '800' },
  bannerCopy: { paddingHorizontal: 18, paddingBottom: 18, gap: 5 },
  bannerTitle: { color: '#fff', fontSize: 20, lineHeight: 28, fontWeight: '900' },
  bannerText: { color: '#DCE9FB', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  homeCard: { width: 218, overflow: 'hidden', borderWidth: 1, borderColor: '#DFE6F0', borderRadius: 17, backgroundColor: '#fff' },
  homeHeart: { position: 'absolute', zIndex: 2, top: 8, right: 8, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.92)' },
  homeHeartOn: { backgroundColor: '#FFF0F3' },
  homeCover: { height: 104, backgroundColor: '#E8EEF7' },
  homePhoto: { width: '100%', height: '100%' },
  homeFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#DBEAFE' },
  homeIndustry: { fontSize: 22 },
  homeIndustryLabel: { paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden', borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.76)', color: '#335C98', fontSize: 10, fontWeight: '900' },
  homeCopy: { minHeight: 128, padding: 12, gap: 4 },
  homeMeta: { color: AppColors.accentInk, fontSize: 11, fontWeight: '800' },
  homeDays: { color: AppColors.accentInk, fontSize: 11, fontWeight: '800' },
  homeTitle: { color: '#1C2B43', fontSize: 15, lineHeight: 21, fontWeight: '900' },
  homeBudget: { color: '#39475D', fontSize: 12, fontWeight: '800' },
  homeAuthor: { color: '#7B8A9E', fontSize: 12, fontWeight: '700' },
  kind: { overflow: 'hidden', paddingHorizontal: 6, borderRadius: 6, fontSize: 10, fontWeight: '800' },
  kindProject: { color: '#0F5FC4', backgroundColor: '#EAF1FF' },
  kindCollab: { color: '#087E8B', backgroundColor: '#E4F7F9' },
  kindNew: { color: '#fff', backgroundColor: '#D92D20', fontSize: 10, fontWeight: '900' },
  rank: { minHeight: 210, marginTop: 4, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16, overflow: 'hidden', borderWidth: 1, borderRadius: 22 },
  rankInset: { position: 'absolute', top: 5, right: 5, bottom: 5, left: 5, borderWidth: 1, borderRadius: 16 },
  rankTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rankBrand: { fontSize: 11, fontWeight: '900', letterSpacing: 1.6 },
  rankMore: { position: 'absolute', top: 15, right: 15, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  crestRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  rankTitle: { marginTop: 3, fontSize: 22, fontWeight: '900', letterSpacing: 6, textAlign: 'center' },
  rankSub: { marginTop: 2, fontSize: 9, fontWeight: '900', letterSpacing: 3, textAlign: 'center' },
  rankFoot: { marginTop: 12, paddingTop: 11, flexDirection: 'row', alignItems: 'flex-end', gap: 14, borderTopWidth: 1 },
  rankLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  rankValue: { marginTop: 3, fontSize: 13, fontWeight: '800' },
});
