import { useSegments } from 'expo-router';
import { createContext, PropsWithChildren, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdOfferSheet } from '@/components/ad-sheet';
import { appTabBarHeight } from '@/constants/tab-bar';
import { useTopSafeInset } from '@/lib/screen-insets';

export type AdSeed = { title?: string; description?: string; draftId?: string; editId?: string; extendId?: string };

type AdSheetValue = {
  open: boolean;
  openAdSheet: (seed?: AdSeed) => void;
  closeAdSheet: () => void;
};

const AdSheetContext = createContext<AdSheetValue | null>(null);

export function AdSheetProvider({ children }: PropsWithChildren) {
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState<AdSeed | null>(null);
  const [generation, setGeneration] = useState(0);
  const openRef = useRef(false);

  const openAdSheet = useCallback((next?: AdSeed) => {
    setSeed(next ?? null);
    if (!openRef.current || next) setGeneration((value) => value + 1);
    openRef.current = true;
    setOpen(true);
  }, []);

  const closeAdSheet = useCallback(() => {
    openRef.current = false;
    setOpen(false);
  }, []);

  const value = useMemo(() => ({ open, openAdSheet, closeAdSheet }), [closeAdSheet, open, openAdSheet]);

  return (
    <AdSheetContext.Provider value={value}>
      <View style={styles.host}>
        {children}
        {open && <AdSheetOverlay key={generation} seed={seed} onClose={closeAdSheet} />}
      </View>
    </AdSheetContext.Provider>
  );
}

function AdSheetOverlay({ seed, onClose }: { seed: AdSeed | null; onClose: () => void }) {
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const topInset = useTopSafeInset();
  const { fontScale } = useWindowDimensions();
  const onTabs = segments[0] === '(tabs)';
  const bottomGap = onTabs ? appTabBarHeight(insets.bottom, fontScale) : insets.bottom;
  return (
    <View style={[styles.overlay, { bottom: bottomGap, paddingTop: topInset }]} accessibilityViewIsModal>
      <AdOfferSheet seed={seed} onClose={onClose} />
    </View>
  );
}

export function useAdSheet() {
  const value = useContext(AdSheetContext);
  if (!value) throw new Error('AdSheetProvider is missing');
  return value;
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 40 },
});
