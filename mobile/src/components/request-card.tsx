import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { AppColors } from '@/constants/app';
import type { BoardRequest } from '@/lib/api';
import { budgetText, workIntentFor, workIntentOptions } from '@/lib/board-view';

export function RequestCard({ item, favorite, highlighted, onOpen, onFavorite, onOffer }: {
  item: BoardRequest; favorite?: boolean; highlighted?: boolean;
  onOpen?: () => void; onFavorite?: () => void; onOffer?: () => void;
}) {
  const intent = workIntentOptions[workIntentFor(item.workIntent)];
  return (
    <View style={[styles.card, highlighted && styles.highlighted]}>
      <View style={styles.top}>
        <Text style={[styles.kind, intent.tone === 'project' ? styles.project : styles.collab]}>{intent.label}</Text>
        <Pressable onPress={onFavorite} hitSlop={12} accessibilityRole="button" accessibilityLabel={favorite ? 'お気に入りを外す' : 'お気に入りに保存'}>
          <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={22} color={favorite ? '#EF4F72' : '#A6B0BF'} />
        </Pressable>
      </View>
      <Pressable onPress={onOpen} disabled={!onOpen} style={styles.body} accessibilityRole="button">
        <Text style={styles.title}>{item.title}</Text>
        {!!item.description && <Text style={styles.description} numberOfLines={2}>{item.description}</Text>}
        {!!item.thumbUrl && <RemoteImage path={item.thumbUrl} style={styles.thumb} alt="" />}
        {!!item.industryTags.length && <View style={styles.tags}>{item.industryTags.map((tag) => <Text key={tag} style={styles.tag}>{tag}</Text>)}</View>}
        <Text style={styles.facts}>{budgetText(item)}　{item.area || 'エリア指定なし'}</Text>
        <View style={styles.person}>
          <View style={styles.avatar}>{item.authorAvatarUrl ? <RemoteImage path={item.authorAvatarUrl} style={styles.avatarImage} alt="" /> : <Text style={styles.avatarText}>{item.authorName.slice(0, 1)}</Text>}</View>
          <View style={styles.personCopy}>
            <Text style={styles.name}>{item.authorName}</Text>
            <Text style={styles.company} numberOfLines={1}>{[item.authorPositionTitle, item.authorCompany].filter(Boolean).join('｜') || item.authorVenue}</Text>
          </View>
          <Text style={styles.count}>オファー {item.offerCount}{item.referralCount > 0 ? `　リファラル ${item.referralCount}` : ''}</Text>
        </View>
      </Pressable>
      {!item.mine && onOffer && (
        <Pressable style={styles.offer} onPress={onOffer} accessibilityRole="button">
          <Text style={styles.offerText}>この人にオファーする</Text>
          <Ionicons name="arrow-forward" size={18} color={AppColors.accentInk} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 16, backgroundColor: '#fff' },
  highlighted: { borderColor: AppColors.blue, backgroundColor: '#F7FAFF' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kind: { overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, fontSize: 12, fontWeight: '800' },
  project: { color: '#0F5FC4', backgroundColor: '#EAF1FF' },
  collab: { color: '#087E8B', backgroundColor: '#E4F7F9' },
  body: { gap: 8 },
  title: { color: AppColors.ink, fontSize: 18, lineHeight: 26, fontWeight: '800' },
  description: { color: '#5C6B82', fontSize: 14, lineHeight: 21 },
  thumb: { width: '100%', aspectRatio: 3 / 2, borderRadius: 10, backgroundColor: '#E8EEF6' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#EEF5FF', color: '#315FA4', fontSize: 12, fontWeight: '700' },
  facts: { color: '#39475D', fontSize: 13, fontWeight: '700' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 36, height: 36, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#E9F0FB' },
  avatarImage: { width: 36, height: 36 },
  avatarText: { color: '#41638F', fontWeight: '800' },
  personCopy: { flex: 1 },
  name: { color: AppColors.ink, fontSize: 14, fontWeight: '800' },
  company: { marginTop: 2, color: AppColors.muted, fontSize: 11 },
  count: { maxWidth: 110, color: AppColors.muted, fontSize: 11, fontWeight: '700', textAlign: 'right' },
  offer: { minHeight: 46, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: AppColors.accentLine, borderRadius: 11, backgroundColor: AppColors.accentSoft },
  offerText: { color: AppColors.accentInk, fontSize: 15, fontWeight: '800' },
});
