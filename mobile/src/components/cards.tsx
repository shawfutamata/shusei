import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { RequestFallbackCover } from '@/components/request-fallback-cover';
import { AppColors } from '@/constants/app';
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
          <Text style={styles.homeBudget} numberOfLines={1}>予算：{budgetText(item)}</Text>
          <Text style={styles.homeAuthor} numberOfLines={1}>業種：{item.industryTags.join('・')||'未設定'}</Text>
        </View>
      </Pressable>
    </View>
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
  homeCopy: { minHeight: 148, padding: 12, gap: 4 },
  homeCopyEqual: {height:198},homeBadgesEqual:{height:48,overflow:'hidden'},homeTitleEqual:{height:42},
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
});
