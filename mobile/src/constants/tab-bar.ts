import { Platform } from 'react-native';

export const compactIosTabBar = Platform.OS === 'ios';
export const tabBarIconSize = compactIosTabBar ? 29 : 26;
export const tabBarLabelLineHeight = 15;

export function tabBarBottomPadding(bottomInset: number) {
  return compactIosTabBar ? bottomInset : Math.max(bottomInset, 14);
}

// 広告シートも同じ高さで止める。iOSでは操作行とホームインジケータの領域を分け、
// 文字サイズを拡大する設定でも、操作行の高さが足りなくならないようにする。
export function appTabBarHeight(bottomInset: number, fontScale: number) {
  const rowHeight = compactIosTabBar
    ? 56 + Math.ceil(tabBarLabelLineHeight * Math.max(fontScale - 1, 0))
    : 70;
  return rowHeight + tabBarBottomPadding(bottomInset);
}
