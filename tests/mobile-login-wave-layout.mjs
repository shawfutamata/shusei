// Androidログイン画面で、全面SVGが操作部とフッターを覆わないこと。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loginWaveArtClipHeight, loginWaveSheetCover } from '../mobile/src/lib/login-wave-layout.ts';

const wave = readFileSync(resolve('mobile/src/components/login-wave.tsx'), 'utf8');
const login = readFileSync(resolve('mobile/src/app/index.tsx'), 'utf8');

assert.match(wave, /loginWaveArtClipHeight/);
assert.match(wave, /overflow:\s*'hidden'/);
assert.match(wave, /clipRule="nonzero"/);
assert.match(wave, /width=\{width\} height=\{height\}/);
assert.match(wave, /style=\{\{ width, height \}\}/);
assert.match(wave, /loginWaveSheetCover/);
assert.match(login, /loginScroll:\s*\{\s*flexGrow:\s*1\s*\}/);
assert.match(login, /LINE連携の解除・退会について/);

const phone = { windowHeight: 844, heroHeight: 844 * 0.52, sheet: [438, 445, 387, 403] };
assert.equal(loginWaveArtClipHeight({ ...phone, introProgress: 0.4 }), 844, '登場中は全面の波を残す');
const settled = loginWaveArtClipHeight({ ...phone, introProgress: 1 });
assert.ok(settled < 500, `落ち着いたあとの波は画面の下まで届かない: ${settled}`);
assert.ok(settled >= 445, `波の最下点は残す: ${settled}`);
assert.ok(settled < phone.windowHeight * 0.7, 'ログインボタンを覆う高さにしない');

const tall = loginWaveArtClipHeight({
  windowHeight: 915,
  heroHeight: 915 * 0.52,
  sheet: [438, 445, 387, 403],
  introProgress: 1,
});
assert.ok(tall < 915 * 0.7, `縦長Androidでも操作域を残す: ${tall}`);
assert.match(loginWaveSheetCover(phone.sheet), /V 860 H -2 Z/);

console.log('mobile login wave layout ok');
