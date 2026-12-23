import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteImage } from '@/components/remote-image';
import {
  containFitSize,
  isPhotoZoomed,
  panPhoto,
  pinchPhotoZoom,
  resetPhotoZoom,
  togglePhotoDoubleTap,
  type PhotoZoomBox,
} from '@/lib/photo-zoom';
import { topSafeInset } from '@/lib/top-safe-inset';

const settle = { duration: 180 };

export function ImageViewer({ path, onClose }: { path: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const insets = useSafeAreaInsets();
  const top = topSafeInset(insets.top, Platform.OS, StatusBar.currentHeight);
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      {/* Modal は別の根になるので、ジェスチャーをここで受け直す。Android でもピンチが届く。 */}
      <GestureHandlerRootView style={styles.flex}>
        <ExpoStatusBar style="light" />
        <View style={[styles.safe, { paddingTop: top, paddingBottom: insets.bottom }]} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="閉じる">
            <Text style={styles.closeText}>× 閉じる</Text>
          </Pressable>
          {failed ? (
            <Pressable style={styles.stage} onPress={onClose} accessibilityRole="button" accessibilityLabel="拡大した画像を閉じる">
              <Text style={styles.error} accessibilityRole="alert">画像を表示できませんでした。</Text>
            </Pressable>
          ) : (
            <ZoomablePhoto path={path} onClose={onClose} onError={() => setFailed(true)} />
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomablePhoto({ path, onClose, onError }: { path: string; onClose: () => void; onError: () => void }) {
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const fitted = containFitSize(natural.width, natural.height, viewport.width, viewport.height);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  const box = useSharedValue<PhotoZoomBox>({ fittedWidth: 1, fittedHeight: 1, viewportWidth: 1, viewportHeight: 1 });

  const syncBox = useCallback((nextViewport: { width: number; height: number }, nextNatural: { width: number; height: number }) => {
    const nextFitted = containFitSize(nextNatural.width, nextNatural.height, nextViewport.width, nextViewport.height);
    const nextBox = {
      fittedWidth: nextFitted.width || nextViewport.width || 1,
      fittedHeight: nextFitted.height || nextViewport.height || 1,
      viewportWidth: nextViewport.width || 1,
      viewportHeight: nextViewport.height || 1,
    };
    box.set(nextBox);
    const clamped = panPhoto({ scale: scale.get(), x: tx.get(), y: ty.get() }, 0, 0, nextBox);
    tx.set(clamped.x);
    ty.set(clamped.y);
  }, [box, scale, tx, ty]);

  const closeIfIdle = useCallback(() => {
    if (!isPhotoZoomed(scale.get())) onClose();
  }, [onClose, scale]);

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart((event) => {
        startScale.set(scale.get());
        startX.set(tx.get());
        startY.set(ty.get());
        startFocalX.set(event.focalX - box.get().viewportWidth / 2);
        startFocalY.set(event.focalY - box.get().viewportHeight / 2);
      })
      .onUpdate((event) => {
        const currentBox = box.get();
        const next = pinchPhotoZoom(
          { scale: startScale.get(), x: startX.get(), y: startY.get() },
          event.scale,
          startFocalX.get(),
          startFocalY.get(),
          event.focalX - currentBox.viewportWidth / 2,
          event.focalY - currentBox.viewportHeight / 2,
          currentBox,
        );
        scale.set(next.scale);
        tx.set(next.x);
        ty.set(next.y);
      })
      .onEnd(() => {
        if (!isPhotoZoomed(scale.get())) {
          const reset = resetPhotoZoom();
          scale.set(withTiming(reset.scale, settle));
          tx.set(withTiming(reset.x, settle));
          ty.set(withTiming(reset.y, settle));
        }
      });

    const pan = Gesture.Pan()
      .maxPointers(1)
      .minDistance(12)
      .averageTouches(true)
      .onStart(() => {
        startX.set(tx.get());
        startY.set(ty.get());
      })
      .onUpdate((event) => {
        const next = panPhoto(
          { scale: scale.get(), x: startX.get(), y: startY.get() },
          event.translationX,
          event.translationY,
          box.get(),
        );
        tx.set(next.x);
        ty.set(next.y);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(280)
      .maxDelay(280)
      .onEnd((event) => {
        const currentBox = box.get();
        const next = togglePhotoDoubleTap(
          { scale: scale.get(), x: tx.get(), y: ty.get() },
          event.x - currentBox.viewportWidth / 2,
          event.y - currentBox.viewportHeight / 2,
          currentBox,
        );
        scale.set(withTiming(next.scale, settle));
        tx.set(withTiming(next.x, settle));
        ty.set(withTiming(next.y, settle));
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDuration(280)
      .onEnd(() => {
        runOnJS(closeIfIdle)();
      });

    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  }, [box, closeIfIdle, scale, startFocalX, startFocalY, startScale, startX, startY, tx, ty]);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }],
  }));

  const imageWidth = fitted.width || viewport.width;
  const imageHeight = fitted.height || viewport.height;

  return (
    <View
      style={styles.stage}
      onLayout={(event) => {
        const next = { width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height };
        setViewport(next);
        syncBox(next, natural);
      }}
    >
      <GestureDetector gesture={gesture}>
        <Animated.View style={styles.stageFill} collapsable={false} accessibilityRole="image" accessibilityLabel="拡大した画像。2本指で拡大縮小、ダブルタップで拡大と等倍を切り替え、拡大中は動かして細部を確認できます">
          <Animated.View style={[imageWidth && imageHeight ? { width: imageWidth, height: imageHeight } : styles.imageFallback, imageStyle]}>
            <RemoteImage
              path={path}
              style={styles.image}
              contentFit="contain"
              cachePolicy="none"
              alt="拡大した画像"
              onError={onError}
              onLoad={(event) => {
                const nextNatural = { width: event.source.width, height: event.source.height };
                setNatural(nextNatural);
                syncBox(viewport, nextNatural);
              }}
            />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#111827' },
  close: { alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 14, minHeight: 48 },
  closeText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  stage: { flex: 1, padding: 12 },
  stageFill: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  imageFallback: { width: '100%', height: '100%' },
  error: { color: '#fff', textAlign: 'center', marginTop: 16 },
});
