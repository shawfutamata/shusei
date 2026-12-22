import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const board = readFileSync(new URL('../app/BoardClient.tsx', import.meta.url), 'utf8');

// 投稿・編集・詳細など、同じシートの本文だけを縦に動かす。
assert.match(board, /className="modal-scroll"/);
assert.match(css, /\.modal-scroll\s*\{[^}]*overflow-x:\s*hidden;[^}]*overflow-y:\s*auto;/);
assert.match(css, /\.modal-scroll\s*\{[^}]*overscroll-behavior-x:\s*none;/);
assert.doesNotMatch(css, /\.modal-scroll\s*\{[^}]*overflow:\s*auto;/);
assert.match(css, /\.modal-backdrop\s*\{[^}]*overflow:\s*hidden;/);
assert.match(css, /\.plan-table-wrap\s*\{[^}]*overscroll-behavior-x:\s*contain;/);
console.log('PASS: モーダル本文は縦スクロールだけ、横送りは部品の中に閉じる');
