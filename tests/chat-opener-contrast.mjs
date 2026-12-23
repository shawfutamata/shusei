// チャットのオファー枠が画面背景に溶けないこと。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mobile = readFileSync(resolve('mobile/src/app/thread.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(mobile, /opener: \{[^}]*backgroundColor: '#FFFFFF'/);
assert.match(mobile, /opener: \{[^}]*borderColor: '#C5D8F0'/);
assert.match(mobile, /thread\.offer\.mine && styles\.openerMine/);
assert.doesNotMatch(mobile, /opener: \{[^}]*backgroundColor: '#F4F8FF'/);
assert.match(css, /\.chat-opener \{[^}]*background:#fff/);
assert.match(css, /\.chat-opener \{[^}]*border:1px solid #c5d8f0/);
assert.match(css, /\.chat-opener-kind b \{[^}]*background:#0f5fc4/);
