import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { RemoteImage } from '@/components/remote-image';
import { RequestFallbackCover } from '@/components/request-fallback-cover';
import { AppColors } from '@/constants/app';
import { serviceName } from '@/constants/brand';
import type { BoardRequest } from '@/lib/api';
import { budgetText, isNewPost, isOpenRequest, workIntentFor, workIntentOptions } from '@/lib/board-view';
import { listingCardStatusLabel } from '@/lib/listing-deadline';
import { adDescriptionPreview } from '@/lib/http-url-text';

function isLocalImage(url: string) {
  return /^(file|content|ph|assets-library|blob):/i.test(url);
}

export function AdBannerView({ title, description, imageUrl, by, radius = 16 }: { title: string; description: string; imageUrl: string; by: string; radius?: number }) {
  const photo = Boolean(imageUrl);
  return (
    <View style={[styles.banner, { borderRadius: radius }]}>
      {!photo && <LinearGradient colors={['#0B4A9E', '#1478D6']} start={{ x: 0.15, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />}
      {photo ? (isLocalImage(imageUrl)
        ? <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" alt="" />
        : <RemoteImage path={imageUrl} style={StyleSheet.absoluteFill} alt="" />) : null}
      <LinearGradient
        colors={photo
          ? ['rgba(8,22,45,0)', 'rgba(8,22,45,0.08)', 'rgba(8,22,45,0.5)', 'rgba(8,22,45,0.86)']
          : ['rgba(8,22,45,0)', 'rgba(8,22,45,0.5)']}
        locations={photo ? [0, 0.28, 0.58, 1] : [0.3, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bannerTag}><Text style={styles.bannerTagText}>PR</Text><Text style={styles.bannerBy} numberOfLines={1}>{by}</Text></View>
      <View style={styles.bannerCopy}>
        <Text style={styles.bannerTitle} numberOfLines={3}>{title || 'こんな人を探しています'}</Text>
        {!!description && <Text style={styles.bannerText} numberOfLines={2}>{adDescriptionPreview(description)}</Text>}
      </View>
    </View>
  );
}

export function HomeRequestCard({ item, favorite, onOpen, onFavorite, grid = false, cardWidth }: { cardWidth?:number; item: BoardRequest; favorite: boolean; onOpen: () => void; onFavorite: () => void; grid?: boolean }) {
  const intent = workIntentOptions[workIntentFor(item.workIntent)];
  return (
    <View style={[styles.homeCard, grid && styles.homeCardGrid,cardWidth!==undefined&&{width:cardWidth}]}>
      <Pressable style={[styles.homeHeart, favorite && styles.homeHeartOn]} onPress={onFavorite} accessibilityLabel={favorite ? 'お気に入りから外す' : 'お気に入りに保存'}>
        <Text style={{ color: favorite ? '#EF4F72' : '#A6B0BF', fontSize: 16 }}>♥</Text>
      </Pressable>
      <Pressable onPress={onOpen} accessibilityRole="button">
        <View style={styles.homeCover}>
          {item.thumbUrl
            ? <RemoteImage path={item.thumbUrl} style={styles.homePhoto} alt="" />
            : <RequestFallbackCover industryTags={item.industryTags} style={styles.homePhoto} />}
        </View>
        <View style={[styles.homeCopy,(grid||cardWidth!==undefined)&&styles.homeCopyEqual]}>
          <View style={[styles.homeBadges,(grid||cardWidth!==undefined)&&styles.homeBadgesEqual]}>
            <Text style={[styles.kind, intent.tone === 'project' ? styles.kindProject : styles.kindCollab]}>{intent.label}</Text>
            {isNewPost(item.createdAt) && isOpenRequest(item) ? <Text style={styles.kindNew}>NEW</Text> : null}
            <Text style={[styles.homeDays, !isOpenRequest(item) && styles.homeEnded]}>{listingCardStatusLabel(item)}</Text>
          </View>
          <Text style={[styles.homeTitle,(grid||cardWidth!==undefined)&&styles.homeTitleEqual]} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.homeBudget} numberOfLines={1}>{budgetText(item)}</Text>
          <Text style={styles.homeAuthor} numberOfLines={1}>{item.authorName}</Text>
        </View>
      </Pressable>
    </View>
  );
}

// Web の app/RankCrest.tsx と .rank-card と同じ図。色は currentColor 相当で、
// ランクごとの配色はカード側が持つ。BRONZE は名前付きの上書きが無い地のカード。
const rankTheme = {
  BRONZE: { colors: ['#FFFDF8', '#EEE6D9'] as const, ink: '#6F5C42', muted: '#8D7A60', line: 'rgba(111,92,66,0.3)', shine: null },
  SILVER: { colors: ['#FBFCFF', '#DFE4EC'] as const, ink: '#4E5B6B', muted: '#78859A', line: 'rgba(78,91,107,0.26)', shine: { cx: '0.75', cy: '0.14', color: '#FFFFFF', opacity: 0.95 } },
  GOLD: { colors: ['#FFFAEC', '#F0E0B6'] as const, ink: '#7A5A12', muted: '#9C8140', line: 'rgba(122,90,18,0.28)', shine: { cx: '0.75', cy: '0.14', color: '#FFFFFF', opacity: 0.9 } },
  PLATINUM: { colors: ['#F7FBFD', '#D5E2EA'] as const, ink: '#2F4A5E', muted: '#5C7488', line: 'rgba(47,74,94,0.26)', shine: { cx: '0.72', cy: '0.12', color: '#FFFFFF', opacity: 0.98 } },
  DIAMOND: { colors: ['#20303F', '#0D151D'] as const, ink: '#EAF4FB', muted: '#A9BECE', line: 'rgba(220,238,250,0.34)', shine: { cx: '0.70', cy: '0.10', color: '#96DCFF', opacity: 0.26 } },
};

// CSS linear-gradient の 145deg（上を 0 度、時計回り）を expo の start/end に落とす。
const rankGradient = {
  start: { x: 0.213, y: 0.09 },
  end: { x: 0.787, y: 0.91 },
};

const laurelLeaves: [number, number, number][] = [[25, 39, -152], [21, 31.5, -157], [17.5, 24, -161], [14, 16.5, -165], [11, 9.5, -169]];

function Laurel({ color, flip = false }: { color: string; flip?: boolean }) {
  return (
    <Svg width={30} height={41} viewBox="-3 -1 40 48" opacity={0.78} style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Path d="M28 43C23.5 35 15.5 21 9 5" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      {laurelLeaves.map(([x, y, rotate], index) => (
        <G key={index} transform={`translate(${x} ${y}) rotate(${rotate}) translate(6 0)`}>
          <Ellipse cx={0} cy={0} rx={6.4} ry={2.7} fill={color} opacity={0.85} />
        </G>
      ))}
    </Svg>
  );
}

function RankEmblem({ rank, color }: { rank: string; color: string }) {
  const mark = rank === 'GOLD' ? (
    <>
      <Path d="M22 4l15 5.5v12.5c0 9.5-6.4 15.8-15 19.5-8.6-3.7-15-10-15-19.5V9.5z" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M15 26h14l2-10.5-5.5 4L22 12l-3.5 7.5-5.5-4z" fill={color} opacity={0.9} />
    </>
  ) : rank === 'PLATINUM' ? (
    <>
      <Path d="M22 3l16.5 9.75v19.5L22 42 5.5 32.25v-19.5z" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M22 11l3 8.8 8.8 3-8.8 3-3 8.8-3-8.8-8.8-3 8.8-3z" fill={color} opacity={0.9} />
    </>
  ) : rank === 'DIAMOND' ? (
    <>
      <Path d="M13 30h18l2-12.5-5.5 4.5L22 8l-5.5 14-5.5-4.5z" fill={color} opacity={0.9} />
      <Path d="M13 33.5h18" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Path d="M11 20L2 13l3 10.5M33 20l9-7-3 10.5" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ) : (
    <>
      <Path d="M11 32h22l3-17-8.5 6L22 9l-5.5 12L8 15z" fill={color} opacity={0.9} />
      <Path d="M11 35.5h22" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </>
  );
  return <Svg width={42} height={44} viewBox="0 0 44 46">{mark}</Svg>;
}

// Compact replica of the existing rank card (same rank palette and crest).
export function RankCardThumbnail({ rank }: { rank: string }) {
  const theme = rankTheme[rank as keyof typeof rankTheme] ?? rankTheme.BRONZE;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{width:106,height:67,borderRadius:7,overflow:'hidden',borderWidth:1,borderColor:theme.line,backgroundColor:theme.colors[1],alignItems:'center',justifyContent:'center'}}>
    <LinearGradient colors={theme.colors} start={rankGradient.start} end={rankGradient.end} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={{position:'absolute',inset:3,borderWidth:1,borderColor:theme.line,borderRadius:4}} />
    <Text style={{position:'absolute',left:7,top:5,color:theme.ink,fontSize:6,fontWeight:'800'}}>♛ {serviceName}</Text>
    <View style={{height:24,width:54,alignItems:'center',justifyContent:'center',marginTop:8}}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'center',width:108,transform:[{scale:0.5}]}}><Laurel color={theme.ink}/><RankEmblem rank={rank} color={theme.ink}/><Laurel color={theme.ink} flip/></View>
    </View>
    <Text style={{fontSize:10,fontWeight:'900',letterSpacing:0.5,color:theme.ink}}>{rank}</Text>
    <Text style={{fontSize:5,letterSpacing:0.5,color:theme.muted}}>MEMBER</Text>
  </View>;
}

export function RankCard({ rank, memberNo, name, onPress }: { rank: string; memberNo: string; name: string; onPress: () => void }) {
  const theme = rankTheme[rank as keyof typeof rankTheme] ?? rankTheme.BRONZE;
  const shineId = `rank-shine-${rank}`;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${rank}会員ランクカード。特典を見る`}>
      <View style={[styles.rank, { backgroundColor: theme.colors[1] }]}>
        <LinearGradient colors={theme.colors} start={rankGradient.start} end={rankGradient.end} style={StyleSheet.absoluteFill} />
        {theme.shine && (
          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
              <RadialGradient id={shineId} cx={theme.shine.cx} cy={theme.shine.cy} r="0.55" gradientUnits="objectBoundingBox">
                <Stop offset="0" stopColor={theme.shine.color} stopOpacity={theme.shine.opacity} />
                <Stop offset="0.32" stopColor={theme.shine.color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${shineId})`} />
          </Svg>
        )}
        <View pointerEvents="none" style={[styles.rankFrame, { borderColor: theme.line }]} />
        <View pointerEvents="none" style={[styles.rankInset, { borderColor: theme.line }]} />
        <View style={styles.rankBody}>
          <View style={styles.rankTop}>
            <Svg width={17} height={14} viewBox="0 0 24 20">
              <Path d="M3 15h18l2.2-12-6.6 4.2L12 1 7.4 7.2.8 3z" fill={theme.ink} />
              <Path d="M3.6 18h16.8" stroke={theme.ink} strokeWidth={2} strokeLinecap="round" />
            </Svg>
            <Text style={[styles.rankBrand, { color: theme.ink }]}>{serviceName}</Text>
          </View>
          <View style={styles.rankCenter}>
            <View style={styles.crestRow}>
              <Laurel color={theme.ink} />
              <RankEmblem rank={rank} color={theme.ink} />
              <Laurel color={theme.ink} flip />
            </View>
            <Text style={[styles.rankTitle, { color: theme.ink }]}>{rank}</Text>
            <Text style={[styles.rankSub, { color: theme.muted }]}>MEMBER</Text>
          </View>
          <View style={[styles.rankFoot, { borderTopColor: theme.line }]}>
            {!!memberNo && (
              <View>
                <Text style={[styles.rankLabel, { color: theme.muted }]}>会員番号</Text>
                <Text style={[styles.rankValue, { color: theme.ink }]}>{memberNo}</Text>
              </View>
            )}
            <View style={memberNo ? styles.rankName : undefined}>
              <Text style={[styles.rankLabel, memberNo ? styles.rankLabelEnd : null, { color: theme.muted }]}>会員名</Text>
              <Text style={[styles.rankValue, memberNo ? styles.rankValueEnd : null, { color: theme.ink }]} numberOfLines={1}>{name}</Text>
            </View>
          </View>
        </View>
        <Text style={[styles.rankMore, { color: theme.muted }]}>特典を見る ›</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { width: '100%', aspectRatio: 3 / 2, overflow: 'hidden', justifyContent: 'flex-end', borderRadius: 16, backgroundColor: '#0B4A9E' },
  bannerTag: { position: 'absolute', left: 11, top: 11, maxWidth: '80%', paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 99, backgroundColor: 'rgba(11,32,66,0.72)' },
  bannerTagText: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  bannerBy: { flexShrink: 1, color: '#fff', fontSize: 10, fontWeight: '800' },
  bannerCopy: { paddingHorizontal: 18, paddingBottom: 18, gap: 5 },
  bannerTitle: { color: '#fff', fontSize: 20, lineHeight: 28, fontWeight: '900' },
  bannerText: { color: '#DCE9FB', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  homeCard: { width: 218, overflow: 'hidden', borderWidth: 1, borderColor: '#DFE6F0', borderRadius: 17, backgroundColor: '#fff' },
  homeCardGrid: { width: '48.5%' },
  homeHeart: { position: 'absolute', zIndex: 2, top: 8, right: 8, width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.92)' },
  homeHeartOn: { backgroundColor: '#FFF0F3' },
  homeCover: { width: '100%', aspectRatio: 3 / 2, overflow: 'hidden', backgroundColor: '#E8EEF7' },
  homePhoto: { width: '100%', height: '100%' },
  homeCopy: { minHeight: 128, padding: 12, gap: 4 },
  homeCopyEqual: {height:178},homeBadgesEqual:{height:48,overflow:'hidden'},homeTitleEqual:{height:42},
  homeMeta: { color: AppColors.accentInk, fontSize: 11, fontWeight: '800' },
  homeBadges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  homeDays: { color: AppColors.accentInk, fontSize: 11, fontWeight: '800' },
  homeEnded: { color: '#8B97AA' },
  homeTitle: { color: '#1C2B43', fontSize: 15, lineHeight: 21, fontWeight: '900' },
  homeBudget: { color: '#39475D', fontSize: 12, fontWeight: '800' },
  homeAuthor: { color: '#7B8A9E', fontSize: 12, fontWeight: '700' },
  kind: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, fontSize: 10, fontWeight: '800' },
  kindProject: { color: '#0F5FC4', backgroundColor: '#EAF1FF' },
  kindCollab: { color: '#087E8B', backgroundColor: '#E4F7F9' },
  kindNew: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, color: '#fff', backgroundColor: '#D92D20', fontSize: 10, fontWeight: '900' },
  rank: { width: '100%', aspectRatio: 1.586, overflow: 'hidden', borderRadius: 22 },
  rankFrame: { ...StyleSheet.absoluteFill, borderWidth: 1, borderRadius: 22 },
  rankInset: { position: 'absolute', top: 5, right: 5, bottom: 5, left: 5, borderWidth: 1, borderRadius: 16 },
  rankBody: { flex: 1, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 19 },
  rankTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rankBrand: { fontSize: 11, fontWeight: '900', letterSpacing: 1.76 },
  rankMore: { position: 'absolute', top: 15, right: 15, zIndex: 2, fontSize: 9, fontWeight: '900', letterSpacing: 0.45 },
  rankCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  crestRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  rankTitle: { marginTop: 3, paddingLeft: 6.9, fontSize: 23, fontWeight: '900', letterSpacing: 6.9, textAlign: 'center' },
  rankSub: { marginTop: 3, paddingLeft: 3.78, fontSize: 9, fontWeight: '900', letterSpacing: 3.78, textAlign: 'center' },
  rankFoot: { paddingTop: 11, flexDirection: 'row', alignItems: 'flex-end', gap: 14, borderTopWidth: 1 },
  rankName: { flex: 1, alignItems: 'flex-end' },
  rankLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 1.28 },
  rankLabelEnd: { textAlign: 'right' },
  rankValue: { marginTop: 3, fontSize: 13, fontWeight: '800' },
  rankValueEnd: { textAlign: 'right' },
});
