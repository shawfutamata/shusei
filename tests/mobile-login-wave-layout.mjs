// Androidログイン画面で、全面SVGが操作部とフッターを覆わないこと。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  loginWaveArtClipHeight,
  loginWaveSheetFill,
  loginWaveViewBox,
  loginWaveViewBoxHeight,
} from '../mobile/src/lib/login-wave-layout.ts';

const wave = readFileSync(resolve('mobile/src/components/login-wave.tsx'), 'utf8');
const login = readFileSync(resolve('mobile/src/app/index.tsx'), 'utf8');

assert.match(wave, /loginWaveArtClipHeight/);
assert.match(wave, /loginWaveSheetFill/);
assert.match(wave, /loginWaveViewBoxHeight/);
assert.match(wave, /overflow:\s*'hidden'/);
assert.match(wave, /clipRule="nonzero"/);
assert.match(wave, /fill=\{loginNavy\}/);
assert.match(wave, /height=\{artClipHeight\}/);
assert.match(wave, /viewBox=\{`0 0 390 \$\{viewBoxHeight\}`\}/);
assert.doesNotMatch(wave, /<Rect x=\{0\} y=\{0\} width=\{390\} height=\{844\} fill=\{loginNavy\}/);
assert.doesNotMatch(wave, /loginWaveSheetCover/);
assert.match(wave, /zIndex: 4/);
assert.match(wave, /duration \+ 120/);
assert.match(login, /loginScroll:\s*\{\s*flexGrow:\s*1\s*\}/);
assert.match(login, /loginPageReady:\s*\{\s*zIndex:\s*3\s*\}/);
assert.match(login, /backgroundColor: loginBackground/);
assert.match(login, /LINE連携の解除・退会について/);

const phone = { windowHeight: 844, heroHeight: 844 * 0.52, sheet: [378, 358, 395, 388] };
assert.equal(loginWaveArtClipHeight({ ...phone, introProgress: 0.4 }), 844, '登場中は全面の波を残す');
const settled = loginWaveArtClipHeight({ ...phone, introProgress: 1 });
assert.ok(settled < 500, `落ち着いたあとの波は画面の下まで届かない: ${settled}`);
assert.ok(settled >= 395, `波の最下点は残す: ${settled}`);
assert.ok(settled < phone.windowHeight * 0.7, 'ログインボタンを覆う高さにしない');
assert.equal(loginWaveViewBoxHeight(settled, phone.windowHeight), loginWaveViewBox.height * (settled / phone.windowHeight));
assert.equal(loginWaveViewBoxHeight(phone.windowHeight, phone.windowHeight), loginWaveViewBox.height);

const tall = loginWaveArtClipHeight({
  windowHeight: 915,
  heroHeight: 915 * 0.52,
  sheet: [378, 358, 395, 388],
  introProgress: 1,
});
assert.ok(tall < 915 * 0.7, `縦長Androidでも操作域を残す: ${tall}`);

const fill = loginWaveSheetFill(phone.sheet);
assert.match(fill, /^M -2 378 C 105 358 266 395 392 388 V -180 H -2 Z$/);
assert.doesNotMatch(fill, /V 844/);
assert.doesNotMatch(fill, /V 860/);

// 登場開始時は境界が画面下より下にあり、紺が画面全体を覆ってよい。
const introSheet = [438 + 485, 445 + 485, 387 + 485, 403 + 485];
assert.ok(Math.min(...introSheet) > loginWaveViewBox.height, '登場開始の境界は画面外');

console.log('mobile login wave layout ok');
