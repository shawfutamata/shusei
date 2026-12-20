import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path, Rect } from 'react-native-svg';
import { serviceName } from '@/constants/brand';
import mark from '@/assets/mark.png';

// 承認済みモックの6層・中間形・色順を、実画面のヘッダーに縮尺して使う。
const colors = ['#F26436', '#A2E5FB', '#48C4F1', '#188ED7', '#155CB5', '#0B3478'];
const offsets = [0, -5, -30, -57, -84, -111];
const login = [-60,101, -4,215, 91,247, 182,211, 279,172, 349,114, 460,143];
const sweep = [-60,570, 28,429, 120,303, 222,237, 319,164, 394,63, 460,39];
const email = [-60,-142, 68,-92, 135,-13, 239,34, 335,73, 352,221, 460,429];
const launch = [-60,1084, 18,1014, 105,956, 219,892, 328,820, 395,761, 460,692];
export const loginNavy = '#082754';
export const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => { const p = clamp(t); return p * p * (3 - 2 * p); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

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
    return Math.round(mix(launch[k] + offset, value, intro) * 10) / 10;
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
    return () => { active = false; change.remove(); };
  }, []);
  return reduced;
}

export function useLoginProgress(to: number, duration: number, reduced: boolean | null, initial = 0) {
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
      current.current = mix(from, to, smooth(t));
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration, reduced]);
  return reduced === true ? to : value;
}

export function LoginWaveHeader({ expanded, reduced, safeTop }: {
  expanded: boolean; reduced: boolean | null; safeTop: number;
}) {
  const intro = useLoginProgress(1, 920, reduced);
  const p = useLoginProgress(expanded ? 1 : 0, 760, reduced);
  const bulge = Math.sin(Math.PI * p);
  const sheet = `M -2 ${mix(376,349,p) + 26*bulge} C 105 ${mix(392,333,p) + 15*bulge} 266 ${mix(325,370,p) - 22*bulge} 392 ${mix(341,350,p) + 15*bulge} V 440 H -2 Z`;
  return (
    <View style={[styles.hero, { paddingTop: safeTop + 15 }]} testID="login-wave">
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
        <Svg width="100%" height="100%" viewBox="0 0 390 395" preserveAspectRatio="none">
          <Rect x={0} y={0} width={390} height={395} fill={loginNavy} />
          {colors.map((color, i) => <Path key={color} d={headerPath(i, p, intro)} fill={color} />)}
          <Path d={sheet} fill="#FFFFFF" />
        </Svg>
      </View>
      <View style={styles.brand}>
        <View style={styles.markBack}><Image source={mark} style={styles.mark} contentFit="contain" alt="" accessible={false} /></View>
        <Text style={styles.brandName}>{serviceName}</Text>
      </View>
      <Text style={[styles.slogan, { transform: [{ translateY: 8 * (1 - intro) }] }]}>つながりを、{'\n'}次のしごとへ。</Text>
    </View>
  );
}

export function LoginWaveCurtain({ reduced, onCovered }: { reduced: boolean | null; onCovered: () => void }) {
  const p = useLoginProgress(1, 480, reduced);
  useEffect(() => { if (p === 1) onCovered(); }, [p, onCovered]);
  if (reduced !== false) return null;
  return (
    <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="login-wave-curtain">
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none">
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
  hero: { minHeight: 255, rowGap: 103, paddingHorizontal: 27, paddingBottom: 36, overflow: 'hidden' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  markBack: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  mark: { width: 25, height: 25 },
  brandName: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', letterSpacing: 2.7, flexShrink: 1 },
  slogan: { color: '#FFFFFF', fontSize: 25, lineHeight: 33, fontWeight: '600' },
});
