import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { useAdSheet } from '@/lib/ad-sheet';

// 広告は画面ではなく、いま見ている画面の上に開くシート。
// タブを押したときはレイアウト側で遷移を止める。ここへ来たときも同じシートを開いて元へ戻す。
export default function AdsScreen() {
  const { openAdSheet } = useAdSheet();
  useFocusEffect(useCallback(() => {
    openAdSheet();
    router.navigate('/(tabs)');
  }, [openAdSheet]));
  return <View style={{ flex: 1, backgroundColor: '#F6F8FC' }} />;
}
