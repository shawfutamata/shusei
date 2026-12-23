import type { PropsWithChildren, Ref } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppColors } from '@/constants/app';
import { useTopSafeInset } from '@/lib/screen-insets';

export function BottomSheet({ title, onClose, children, keyboard = false, scrollRef }: PropsWithChildren<{
  title: string;
  onClose: () => void;
  keyboard?: boolean;
  scrollRef?: Ref<ScrollView>;
}>) {
  const topInset = useTopSafeInset();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.overlay, { paddingTop: topInset }]} behavior={keyboard && Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          <View style={styles.handle} />
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="閉じる">
              <Text style={styles.closeText}>× 閉じる</Text>
            </Pressable>
          </View>
          <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>{children}</ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,32,54,0.52)' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 620, maxHeight: '90%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: AppColors.line, alignSelf: 'center', marginTop: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 4, borderBottomColor: AppColors.line, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, color: AppColors.ink, fontSize: 21, fontWeight: '800' },
  close: { justifyContent: 'center', paddingHorizontal: 8, minHeight: 48 },
  closeText: { color: AppColors.blueDark, fontSize: 15, fontWeight: '700' },
  body: { gap: 12, padding: 18 },
});
