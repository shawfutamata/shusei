// アプリのログイン照合値。Hermes に無い Web Crypto / btoa を使わず、サーバーが受け付ける形になること。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mobileAppStateFromBytes } from '../mobile/src/lib/app-state.ts';

const root = resolve('.');
const mobileSrc = join(root, 'mobile/src');

function stripCommentsAndStrings(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
}

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });
}

const forbidden = [
  [/\bcrypto\s*\.\s*(?:getRandomValues|randomUUID|subtle)\b/, 'Web Crypto の呼び出し'],
  [/(?:globalThis|window|global)\s*\.\s*crypto\b/, 'Web Crypto グローバルの参照'],
  [/\bSubtleCrypto\b/, 'SubtleCrypto'],
  [/(?:^|[^\w$])crypto\b/, '未定義になり得る crypto 識別子'],
  [/\b(?:btoa|atob)\s*\(/, 'btoa / atob'],
];

for (const file of sourceFiles(mobileSrc)) {
  const code = stripCommentsAndStrings(readFileSync(file, 'utf8'));
  for (const [pattern, label] of forbidden) {
    assert.equal(pattern.test(code), false, `${file} に ${label} が残っています`);
  }
}

const oauth = readFileSync(join(mobileSrc, 'lib/oauth.ts'), 'utf8');
assert.match(oauth, /getRandomBytesAsync\(32\)/);
assert.match(oauth, /signInWithProvider\(provider: 'google' \| 'line'\)/);
assert.match(oauth, /registerFromApp\(/);
assert.match(oauth, /completePendingAppAuth\(/);
assert.match(oauth, /exchangeOAuth\(code, state\)/);
assert.match(oauth, /memberhub:\/\/auth/);
assert.match(oauth, /\/register\?client=app&app_state=/);
assert.match(oauth, /loadLineLoginAvailability/);
const loginScreen = readFileSync(join(mobileSrc, 'app/index.tsx'), 'utf8');
assert.match(loginScreen, /registerFromApp/);
assert.match(loginScreen, /loadLineLoginAvailability/);
assert.match(loginScreen, /もう一度確認する/);
assert.doesNotMatch(loginScreen, /openPage\('\/register'\)/);
const tabsLayout = readFileSync(join(mobileSrc, 'app/(tabs)/_layout.tsx'), 'utf8');
assert.doesNotMatch(tabsLayout, /Redirect href="\/"/);
const rootLayout = readFileSync(join(mobileSrc, 'app/_layout.tsx'), 'utf8');
assert.match(rootLayout, /Stack\.Protected/);
assert.match(rootLayout, /SessionGuard/);

for (let sample = 0; sample < 64; sample += 1) {
  const bytes = Uint8Array.from({ length: 32 }, (_, index) => (sample * 17 + index * 13) & 255);
  const state = mobileAppStateFromBytes(bytes);
  assert.equal(state, Buffer.from(bytes).toString('base64url'));
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
}

assert.throws(() => mobileAppStateFromBytes(new Uint8Array(31)), /ログインの確認に失敗しました/);
assert.throws(() => mobileAppStateFromBytes(new Uint8Array(33)), /ログインの確認に失敗しました/);

const distinct = new Set(Array.from({ length: 8 }, (_, index) => mobileAppStateFromBytes(Uint8Array.from({ length: 32 }, (__, byte) => (index + 1) * (byte + 3) & 255))));
assert.equal(distinct.size, 8);
console.log('mobile app state ok');
