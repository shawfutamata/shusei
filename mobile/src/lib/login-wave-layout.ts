// ログイン波の座標は 390x844 のプレビュー空間。画面へは縦横独立に伸ばす。
export const loginWaveViewBox = { width: 390, height: 844 } as const;

export function loginWaveArtClipHeight({
  windowHeight,
  heroHeight,
  sheet,
  introProgress,
}: {
  windowHeight: number;
  heroHeight: number;
  sheet: readonly number[];
  introProgress: number;
}) {
  // 登場中は波が画面下まで降りるので、全面のままにする。
  if (introProgress < 1 || windowHeight <= 0) return windowHeight;
  const scaleY = windowHeight / loginWaveViewBox.height;
  const waveBottom = Math.max(...sheet) * scaleY;
  // 曲線の最下点まで残し、AndroidでClipPathが効かなくても本文へ被せない。
  return Math.min(windowHeight, Math.max(heroHeight, waveBottom + 2));
}

export function loginWaveSheetCover(sheet: readonly number[]) {
  return `M -2 ${sheet[0]} C 105 ${sheet[1]} 266 ${sheet[2]} 392 ${sheet[3]} V 860 H -2 Z`;
}
