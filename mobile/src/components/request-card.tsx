import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { RequestFallbackCover } from '@/components/request-fallback-cover';
import { AppColors } from '@/constants/app';
import type { BoardRequest } from '@/lib/api';
import { budgetText, isNewPost, isOpenRequest, workIntentFor, workIntentOptions } from '@/lib/board-view';
import { listingCardStatusLabel } from '@/lib/listing-deadline';

export function RequestCard({ item, favorite, highlighted, onOpen, onFavorite }: {
  item: BoardRequest; favorite?: boolean; highlighted?: boolean;
  onOpen?: () => void; onFavorite?: () => void; onOffer?: () => void;
}) {
  const intent = workIntentOptions[workIntentFor(item.workIntent)];
  const open = isOpenRequest(item);
  return (
    <Pressable style={[styles.card, !open && styles.closed, highlighted && styles.highlighted]} onPress={onOpen} disabled={!onOpen} accessibilityRole="button">
      <View style={styles.row}>
        <View style={styles.main}>
          <View style={styles.badges}>
            <Text style={[styles.kind, intent.tone === 'project' ? styles.project : styles.collab]}>{intent.label}</Text>
            {item.sample && <Text style={styles.sample}>サンプル</Text>}
            {isNewPost(item.createdAt) && open && <Text style={styles.fresh}>NEW</Text>}
          </View>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.facts} numberOfLines={1}>
            <Text style={styles.budget}>{budgetText(item)}</Text>
            <Text style={styles.area}>{`  ${item.area || 'エリア指定なし'}`}</Text>
            {item.industryTags.slice(0, 2).map((tag) => <Text key={tag} style={styles.tag}>{`  ${tag}`}</Text>)}
          </Text>
        </View>
        {/* 横長・縦長・正方形のどれでも、正方形の枠いっぱいに cover で収める。 */}
        {item.thumbUrl
          ? <RemoteImage path={item.thumbUrl} style={styles.thumb} contentFit="cover" alt="" />
          : <RequestFallbackCover industryTags={item.industryTags} size="thumb" />}
      </View>
      <View style={styles.foot}>
        <View style={styles.author}>
          <View style={styles.avatar}>{item.authorAvatarUrl ? <RemoteImage path={item.authorAvatarUrl} style={styles.avatarImage} alt="" /> : <Text style={styles.avatarText}>{item.authorName.slice(0, 1)}</Text>}</View>
          <Text style={styles.name} numberOfLines={1}>{item.authorName}</Text>
          <Text style={styles.company} numberOfLines={1}>{item.authorCompany || '会社名未設定'}</Text>
        </View>
        <View style={styles.actions}>
          <Text style={[styles.deadline, !open && styles.ended]}>{listingCardStatusLabel(item)}</Text>
          <Pressable style={[styles.heart, favorite && styles.heartOn]} onPress={onFavorite} hitSlop={8} accessibilityLabel={favorite ? 'お気に入りから外す' : 'お気に入りに保存'}>
            <Text style={{ color: favorite ? '#EF4F72' : '#A6B0BF', fontSize: 15 }}>♥</Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 13, paddingTop: 11, paddingBottom: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  closed: { backgroundColor: '#F7F9FC' },
  highlighted: { borderColor: AppColors.blue },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  main: { flex: 1, minWidth: 0 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  kind: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, fontSize: 10, fontWeight: '800' },
  project: { color: '#0F5FC4', backgroundColor: '#EAF1FF' },
  collab: { color: '#087E8B', backgroundColor: '#E4F7F9' },
  sample: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: '#EEF1F6', color: '#5C6B82', fontSize: 10, fontWeight: '800' },
  fresh: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: '#D92D20', color: '#fff', fontSize: 10, fontWeight: '900' },
  title: { marginTop: 6, color: AppColors.ink, fontSize: 15, lineHeight: 21, fontWeight: '900' },
  facts: { marginTop: 8 },
  budget: { color: '#0F5FC4', fontSize: 12, fontWeight: '900' },
  area: { color: '#7B899D', fontSize: 10, fontWeight: '800' },
  tag: { overflow: 'hidden', color: '#446AAB', fontSize: 10, fontWeight: '900' },
  thumb: { width: 110, height: 110, overflow: 'hidden', borderRadius: 10, backgroundColor: '#EEF2F8' },
  foot: { marginTop: 8, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: '#F1F4F8' },
  author: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  avatar: { width: 26, height: 26, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#E9F0FB' },
  avatarImage: { width: 26, height: 26 },
  avatarText: { color: '#41638F', fontSize: 10, fontWeight: '800' },
  name: { flexShrink: 1, minWidth: 0, color: '#243B5C', fontSize: 11, fontWeight: '900' },
  company: { flex: 1, minWidth: 0, color: '#8B97AA', fontSize: 10, fontWeight: '700' },
  actions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  deadline: { color: AppColors.accentInk, fontSize: 11, fontWeight: '800' },
  ended: { color: '#8B97AA' },
  heart: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: '#F0F4F9' },
  heartOn: { backgroundColor: '#FFF0F3' },
});
