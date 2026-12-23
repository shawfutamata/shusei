// Android 15/16 の edge-to-edge では、標準の SafeAreaView が上部余白を付けない。
// insets.top が取れるときはそれを使い、0 の端末だけ StatusBar の高さで補う。
// Android は iPhone と同じくらい、ステータスバーとヘッダーのあいだにゆとりを残す。
const ANDROID_MIN_TOP = 48;

export function topSafeInset(insetTop: number, platform: string, statusBarHeight?: number | null) {
  if (platform === 'android') {
    const measured = insetTop > 0 ? insetTop : (statusBarHeight && statusBarHeight > 0 ? statusBarHeight : 24);
    return Math.max(measured, ANDROID_MIN_TOP);
  }
  return insetTop > 0 ? insetTop : 0;
}
