import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { serviceName } from '@/constants/brand';
import { loginWaveArtClipHeight, loginWaveSheetFill, loginWaveViewBoxHeight } from '@/lib/login-wave-layout';
import mark from '@/assets/mark.png';

// プレビューと同じ座標を全画面に描き、波を小さなヘッダーへ押し込まない。
const colors = ['#F26436', '#A2E5FB', '#48C4F1', '#188ED7', '#155CB5', '#0B3478'];
const offsets = [0, -5, -35, -68, -101, -134];
const login = [-60,141, -4,255, 91,287, 182,251, 279,212, 349,154, 460,183];
const sweep = [-60,570, 28,429, 120,303, 222,237, 319,164, 394,63, 460,39];
const email = [-60,-142, 68,-92, 135,-13, 239,34, 335,73, 352,221, 460,429];
const launch = [-60,1084, 18,1014, 105,956, 219,892, 328,820, 395,761, 460,692];
export const loginNavy = '#082754';
export const clamp = (t: number) => Math.max(0, Math.min(1, t));
export const smooth = (t: number) => { const p = clamp(t); return p * p * (3 - 2 * p); };
const ease = (t: number) => { const p = clamp(t); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function loginIntroState(ms: number) {
  return {
    progress: smooth((ms - 570) / 1380),
    reveal: smooth((ms - 1210) / 680),
    travel: ease((ms - 700) / 1120),
    splashOpacity: 1 - smooth((ms - 570) / 800),
    brandOpacity: smooth((ms - 100) / 420),
    wordOpacity: smooth((ms - 290) / 400),
  };
}

function path(c: number[], bottom = -180) {
  return `M ${c.slice(0, 2).join(' ')} C ${c.slice(2, 8).join(' ')} C ${c.slice(8).join(' ')} L 530 ${bottom} H -140 Z`;
}

function headerPath(i: number, progress: number, intro: number) {
  const q = clamp((progress - i * .018) / (1 - i * .018));
  return path(login.map((a, k) => {
    const offset = k % 2 ? offsets[i] * (.85 + k / 14 * .15) : 0;
    const destination = k % 2 ? email[k] + offsets[i] * 1.05 : email[k] + i * 8;
    const value = q < .43
      ? mix(a + offset, sweep[k] + offset, smooth(q / .43))
      : mix(sweep[k] + offset, destination, smooth((q - .43) / .57));
    return Math.round(mix(launch[k] + offset, value, intro) * 1000) / 1000;
  }));
}

export function useReducedLoginMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setReduced(query.matches);
      update();
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    let active = true;
    let changed = false;
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      changed = true;
      if (active) setReduced(value);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active && !changed) setReduced(value);
    }).catch(() => { if (active && !changed) setReduced(true); });
    // Android実機で判定が返らないと登場が進まず、ログイン操作へ進めない。
    const fallback = setTimeout(() => { if (active && !changed) setReduced(false); }, 500);
    return () => { active = false; clearTimeout(fallback); change.remove(); };
  }, []);
  return reduced;
}

export function useLoginProgress(to: number, duration: number, reduced: boolean | null, initial = 0, linear = false) {
  const current = useRef(initial);
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (reduced === null || to === current.current) return;
    if (reduced) {
      current.current = to;
      const instant = requestAnimationFrame(() => setValue(to));
      return () => cancelAnimationFrame(instant);
    }
    const from = current.current;
    let started: number | undefined;
    let frame = 0;
    const tick = (time: number) => {
      started ??= time;
      const t = clamp((time - started) / duration);
      current.current = mix(from, to, linear ? t : ease(t));
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // requestAnimationFrameが途中で止まっても、登場完了後の切り抜き判定まで進める。
    const timeout = setTimeout(() => {
      current.current = to;
      setValue(to);
    }, duration + 120);
    return () => { cancelAnimationFrame(frame); clearTimeout(timeout); };
  }, [to, duration, reduced, linear]);
  return reduced === true ? to : value;
}

export function LoginWaveHeader({ progress: p, introTime, safeTop, onBack, backDisabled }: {
  progress: number; introTime: number; safeTop: number; onBack: () => void; backDisabled: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const scaleY = height / 844;
  const titleScale = Math.min(scaleY, 1);
  const intro = loginIntroState(introTime);
  const bulge = Math.sin(Math.PI * p);
  const down = (1 - intro.progress) * 485;
  const sheet = [mix(438,378,p) + 61*bulge + down, mix(445,358,p) + 38*bulge + down, mix(387,395,p) - 21*bulge + down, mix(403,388,p) + 24*bulge + down];
  // 境界の上だけを描く。登場中はSVGが画面下まで届き、落ち着くと白い本文が現れる。
  const clip = loginWaveSheetFill(sheet);
  const heroHeight = height * .52 - 60 * scaleY * p;
  // 全面の紺矩形は使わない。AndroidでClipPathやoverflowが外れても、波の下は塗らない。
  const artClipHeight = loginWaveArtClipHeight({ windowHeight: height, heroHeight, sheet, introProgress: intro.progress });
  const viewBoxHeight = loginWaveViewBoxHeight(artClipHeight, height);
  const settled = intro.progress >= 1;
  const brandTop = Math.max(safeTop + 7, 54 * scaleY);
  const markSize = mix(80, 36, intro.travel);
  const brandOpacity = intro.brandOpacity * (1 - smooth((p - .08) / .4));
  const backOpacity = smooth((p - .58) / .34) * intro.reveal;
  const choicesOpacity = (1 - smooth(p / .46)) * intro.reveal;
  const emailOpacity = smooth((p - .52) / .38) * intro.reveal;
  return (
    <View style={[styles.hero, { height: heroHeight }, settled && styles.heroSettled]} testID="login-wave" pointerEvents="box-none">
      <View style={[styles.art, { width, height: artClipHeight }]} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" collapsable={false}>
        <Svg width={width} height={artClipHeight} viewBox={`0 0 390 ${viewBoxHeight}`} preserveAspectRatio="none" pointerEvents="none" style={{ width, height: artClipHeight, backgroundColor: 'transparent' }}>
          <Defs><ClipPath id="login-wave-sheet"><Path d={clip} /></ClipPath></Defs>
          <Path d={clip} fill={loginNavy} />
          <G clipPath="url(#login-wave-sheet)" clipRule="nonzero">
            {colors.map((color, i) => <Path key={color} d={headerPath(i, p, intro.progress)} fill={color} />)}
          </G>
          {intro.splashOpacity > 0 && <Rect x={0} y={0} width={390} height={844} fill="#135BB9" opacity={intro.splashOpacity} />}
        </Svg>
      </View>
      <View style={[styles.markBack, { left: mix((width - 80) / 2, 28, intro.travel), top: mix(319 * scaleY, brandTop, intro.travel), width: markSize, height: markSize, borderRadius: markSize / 4, opacity: brandOpacity }]} pointerEvents="none">
        <Image source={mark} style={{ width: markSize * .68, height: markSize * .68 }} contentFit="contain" accessible={false} alt="" />
      </View>
      <Text maxFontSizeMultiplier={1} style={[styles.brandName, { left: mix(0, 76, intro.travel), top: mix(420 * scaleY, brandTop + 6, intro.travel), width: mix(width, 96, intro.travel), fontSize: mix(30, 19, intro.travel), lineHeight: mix(40, 26, intro.travel), letterSpacing: mix(4.5, 2.7, intro.travel), opacity: brandOpacity * intro.wordOpacity }]} accessibilityElementsHidden={brandOpacity < 0.99}>{serviceName}</Text>
      <Pressable style={[styles.back, { top: brandTop - 2, opacity: backOpacity }]} onPress={onBack} disabled={backDisabled || backOpacity < 1} accessibilityRole="button" accessibilityLabel="ログイン方法の選択に戻る" accessibilityElementsHidden={backOpacity < 1} importantForAccessibility={backOpacity < 1 ? 'no-hide-descendants' : 'auto'}>
        <Text style={styles.backText}>←  戻る</Text>
      </Pressable>
      <View style={[styles.markBack, styles.smallMark, { top: brandTop, opacity: backOpacity }]} pointerEvents="none" accessible={false}>
        <Image source={mark} style={styles.mark} contentFit="contain" accessible={false} alt="" />
      </View>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[styles.slogan, { fontSize: 32 * titleScale, lineHeight: 42 * titleScale, top: 296 * scaleY - 26 * p + (1 - intro.reveal) * 28, opacity: choicesOpacity }]} accessibilityElementsHidden={choicesOpacity < 0.99} importantForAccessibility={choicesOpacity < 0.99 ? 'no-hide-descendants' : 'auto'}>つながりを、{'\n'}次のしごとへ。</Text>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[styles.slogan, { fontSize: 32 * titleScale, lineHeight: 42 * titleScale, top: 239 * scaleY + 22 * (1 - p), opacity: emailOpacity }]} accessibilityElementsHidden={emailOpacity < 0.99} importantForAccessibility={emailOpacity < 0.99 ? 'no-hide-descendants' : 'auto'}>メールで{'\n'}ログイン。</Text>
    </View>
  );
}

export function LoginWaveCurtain({ reduced, onCovered }: { reduced: boolean | null; onCovered: () => void }) {
  const p = useLoginProgress(1, 480, reduced);
  const { width, height } = useWindowDimensions();
  useEffect(() => { if (p === 1) onCovered(); }, [p, onCovered]);
  if (reduced !== false) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.curtain]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="login-wave-curtain">
      <Svg width={width} height={height} viewBox="0 0 390 844" preserveAspectRatio="none">
        {[...colors.slice(0, 5), loginNavy].map((color, i) => {
          const t = clamp((p - i * .015) / (1 - i * .015));
          const c = launch.map((n, k) => k % 2 ? mix(n + 320, email[k] - 680, t) : n);
          return <Path key={color} d={path(c, 910)} fill={color} />;
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'visible', zIndex: 2 },
  // 登場後は操作面をヒーローより前に出し、残ったSVGがボタンを奪わないようにする。
  heroSettled: { zIndex: 1 },
  curtain: { zIndex: 10 },
  art: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', zIndex: 0 },
  markBack: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', zIndex: 4 },
  smallMark: { right: 28, width: 36, height: 36, borderRadius: 9 },
  mark: { width: 24, height: 24 },
  brandName: { position: 'absolute', color: '#FFFFFF', fontWeight: '700', textAlign: 'center', zIndex: 4 },
  back: { position: 'absolute', left: 28, minHeight: 44, minWidth: 88, justifyContent: 'center', zIndex: 4 },
  backText: { color: '#FFFFFF', fontSize: 14, lineHeight: 22, fontWeight: '500' },
  // 装飾見出しだけを固定し、ボタン・入力・案内のOS文字拡大はそのまま使う。
  slogan: { position: 'absolute', left: 28, right: 24, color: '#FFFFFF', fontSize: 32, lineHeight: 42, fontWeight: '600', zIndex: 4 },
});
