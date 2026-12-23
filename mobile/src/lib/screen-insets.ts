import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { topSafeInset } from './top-safe-inset';

export { topSafeInset };

export function useTopSafeInset() {
  const insets = useSafeAreaInsets();
  return topSafeInset(insets.top, Platform.OS, StatusBar.currentHeight);
}
