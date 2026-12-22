import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import fallbackArt from '@/assets/request-fallback-03b.webp';
import { getIndustryIconSource } from '@/constants/industry-icons';
import { getRequestCoverIndustry } from '@/constants/industries';

// Web の .home-request-cover:not(.has-photo) と同じ、TASUKIの輪＋業種アイコン＋業種ラベル。
export function RequestFallbackCover({ industryTags, size = 'card', style }: {
  industryTags: string[];
  size?: 'card' | 'thumb' | 'detail';
  style?: StyleProp<ViewStyle>;
}) {
  const cover = getRequestCoverIndustry(industryTags);
  const icon = getIndustryIconSource(cover.group);
  const compact = size === 'thumb';
  return (
    <View
      style={[styles.cover, size === 'thumb' && styles.thumb, size === 'detail' && styles.detail, style]}
      accessibilityRole="image"
      accessibilityLabel={`${cover.industry}の案件。写真はまだありません`}
    >
      <Image source={fallbackArt} style={StyleSheet.absoluteFill} contentFit="cover" alt="" />
      <Image
        source={icon}
        style={compact ? styles.iconThumb : styles.icon}
        contentFit="contain"
        tintColor="#0B4A9E"
        alt=""
      />
      <Text style={[styles.label, compact && styles.labelThumb]} numberOfLines={1}>{cover.industry}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#DBEAFE',
  },
  thumb: { width: 110, height: 110, gap: 4, borderRadius: 10 },
  detail: { width: '100%', aspectRatio: 3 / 2, borderRadius: 14 },
  icon: { width: 36, height: 36 },
  iconThumb: { width: 32, height: 32 },
  label: {
    maxWidth: '86%',
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.76)',
    color: '#335C98',
    fontSize: 10,
    fontWeight: '900',
  },
  labelThumb: { paddingHorizontal: 7, paddingVertical: 3, fontSize: 10 },
});
