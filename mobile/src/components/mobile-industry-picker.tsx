import { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenScrollContext } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { getIndustryGroup, industryCatalog } from '@/constants/industries';

export function MobileIndustryPicker({ label, selected, limit, onToggle, description }: {
  label: string;
  selected: string[];
  limit: number;
  onToggle: (value: string) => void;
  description?: string;
}) {
  // 直すときは、すでに選んである業種の分類から開く。先頭が IT のままだと、選んだ内容が消えたように見える。
  const [groupName, setGroupName] = useState<string>(() => getIndustryGroup(selected[0] ?? '')?.name ?? industryCatalog[0].name);
  const active = industryCatalog.find((group) => group.name === groupName) ?? industryCatalog[0];
  const scrollRef = useContext(ScreenScrollContext);
  const detailRef = useRef<View>(null);
  const [slideRequest, setSlideRequest] = useState(0);

  useEffect(() => {
    if (!slideRequest) return;
    const scroll = scrollRef?.current;
    const detail = detailRef.current;
    if (!scroll || !detail) return;
    const host = findNodeHandle(scroll);
    if (!host) return;
    const slide = (animated: boolean) => {
      detail.measureLayout(host, (_x, y) => {
        scroll.scrollTo({ y: Math.max(0, y - 12), animated });
      }, () => undefined);
    };
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => slide(!reduced)).catch(() => slide(true));
  }, [slideRequest, scrollRef]);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.guide}>大分類を切り替えると、別のジャンルからも選べます。選んだ業種は切り替えても残ります（{selected.length} / {limit}個）</Text>
      {!!description && <Text style={styles.guide}>{description}</Text>}
      <View style={styles.categories} accessibilityLabel="業種の大分類">
        {industryCatalog.map((group) => {
          const current = active.name === group.name;
          const count = selected.filter((value) => (getIndustryGroup(value)?.name ?? 'その他') === group.name).length;
          return (
            <Pressable key={group.name} accessibilityRole="tab" accessibilityState={{ selected: current }} onPress={() => { setGroupName(group.name); setSlideRequest((value) => value + 1); }} style={[styles.category, current && styles.categoryOn]}>
              <Text style={[styles.label, current && styles.chipTextOn]}>{group.name}{count > 0 ? `（${count}個選択）` : ''}</Text>
            </Pressable>
          );
        })}
      </View>
      <View ref={detailRef} collapsable={false}>
        <Text style={styles.label}>{active.name}の詳細業種</Text>
        <View style={styles.chips}>
          {active.children.map((industry) => {
            const checked = selected.includes(industry);
            const disabled = !checked && selected.length >= limit;
            return (
              <Pressable key={industry} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => onToggle(industry)} style={[styles.chip, checked && styles.chipOn, disabled && styles.chipDisabled]}>
                <Text style={[styles.chipText, checked && styles.chipTextOn]}>{industry}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {selected.length > 0 && <View style={styles.container}>
        <Text style={styles.guide}>選択中（押すと外せます）</Text>
        <View style={styles.chips}>
          {selected.map((industry) => (
            <Pressable key={industry} accessibilityRole="button" accessibilityLabel={`${industry}を外す`} onPress={() => onToggle(industry)} style={[styles.chip, styles.chipOn]}>
              <Text style={[styles.chipText, styles.chipTextOn]}>{industry} ×</Text>
            </Pressable>
          ))}
        </View>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  label: { color: AppColors.ink, fontSize: 15, fontWeight: '700' },
  guide: { color: AppColors.muted, fontSize: 14, lineHeight: 21 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 4 },
  category: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderColor: AppColors.line, borderWidth: 1, borderRadius: 8, backgroundColor: '#fff' },
  categoryOn: { borderColor: AppColors.blue, backgroundColor: AppColors.paleBlue },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: AppColors.line },
  chipOn: { backgroundColor: AppColors.paleBlue, borderColor: AppColors.blue },
  chipDisabled: { opacity: 0.55 },
  chipText: { fontSize: 14, color: AppColors.ink },
  chipTextOn: { color: AppColors.blueDark, fontWeight: '800' },
});
