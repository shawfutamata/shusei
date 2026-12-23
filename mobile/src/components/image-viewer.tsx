import { useState } from 'react';
import { Modal, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteImage } from '@/components/remote-image';
import { topSafeInset } from '@/lib/top-safe-inset';

export function ImageViewer({ path, onClose }: { path: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const insets = useSafeAreaInsets();
  const top = topSafeInset(insets.top, Platform.OS, StatusBar.currentHeight);
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.safe, { paddingTop: top, paddingBottom: insets.bottom }]} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="閉じる">
          <Text style={styles.closeText}>× 閉じる</Text>
        </Pressable>
        <Pressable style={styles.stage} onPress={onClose} accessibilityRole="button" accessibilityLabel="拡大した画像を閉じる">
          {failed ? <Text style={styles.error} accessibilityRole="alert">画像を表示できませんでした。</Text> : (
            <RemoteImage path={path} style={styles.image} contentFit="contain" cachePolicy="none" alt="拡大した画像" onError={() => setFailed(true)} />
          )}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#111827' },
  close: { alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 14, minHeight: 48 },
  closeText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  stage: { flex: 1, padding: 12 },
  image: { flex: 1, width: '100%' },
  error: { color: '#fff', textAlign: 'center', marginTop: 16 },
});
