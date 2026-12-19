import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppColors } from '@/constants/app';

const steps = [
  { icon: 'home-outline', title: 'ホームの見方', body: '「あなたにおすすめ」で、登録した業種に合う案件や会員を見られます。一度開いた案件は「最近見た案件」から見直せます。' },
  { icon: 'search-outline', title: '案件を探す・人を探す', body: '画面右上の「案件を探す」を押します。仕事を探すか、人を探すかを選び、キーワードや業種で絞り込みます。' },
  { icon: 'add-circle-outline', title: '案件を投稿する', body: '下の「案件を投稿」から「仕事を探す」または「仕事を出す」を選びます。仕事の内容や相談したいことを書いて投稿しましょう。' },
  { icon: 'chatbubbles-outline', title: 'オファーとメッセージ', body: '気になる案件にはオファーを送れます。届いた返事や、やり取りの続きは、下の「メッセージ」で確認できます。' },
  { icon: 'person-outline', title: 'マイページとランクの特典', body: 'マイページでプロフィールや通知を設定できます。招待した仲間が参加するとランクが上がります。ランクを押すと、使える特典を確認できます。' },
] as const;

export function TutorialModal({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;
  return (
    <BottomSheet title="使い方ガイド" onClose={onClose}>
      <View style={styles.progress}>
        <Text style={styles.count}>{steps.length}ステップ中 {index + 1}</Text>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.dots}>
          {steps.map((item, i) => <View key={item.title} style={[styles.dot, i <= index && styles.active]} />)}
        </View>
      </View>
      <View style={styles.step} aria-live="polite">
        <Ionicons name={step.icon} size={30} color={AppColors.blueDark} accessible={false} />
        <Text style={styles.title} accessibilityRole="header">{step.title}</Text>
        <Text style={styles.body}>{step.body}</Text>
      </View>
      <View style={styles.controls}>
        {index > 0 && <Pressable style={styles.previous} accessibilityRole="button" onPress={() => setIndex(index - 1)}><Text style={styles.previousText}>前へ</Text></Pressable>}
        <Pressable style={styles.next} accessibilityRole="button" onPress={() => last ? onClose() : setIndex(index + 1)}><Text style={styles.nextText}>{last ? 'ガイドを完了する' : '次へ'}</Text></Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  progress: { gap: 8 },
  count: { fontSize: 15, fontWeight: '800', color: AppColors.blueDark },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { flex: 1, height: 5, borderRadius: 3, backgroundColor: AppColors.line },
  active: { backgroundColor: AppColors.blueDark },
  step: { paddingVertical: 12, gap: 8 },
  title: { fontSize: 21, fontWeight: '900', color: AppColors.ink },
  body: { fontSize: 17, lineHeight: 26, color: '#3B526E' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previous: { minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center', backgroundColor: AppColors.paleBlue, borderRadius: 8 },
  previousText: { color: AppColors.blueDark, fontSize: 17, fontWeight: '800' },
  next: { minHeight: 48, flexGrow: 1, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', backgroundColor: AppColors.blueDark, borderRadius: 8 },
  nextText: { color: AppColors.white, fontSize: 17, fontWeight: '800', textAlign: 'center' },
});
