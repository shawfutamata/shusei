// 案件投稿の「詳しく書く」は、薄い破線の箱ではなく、投稿ボタンと区別できる紺の塗りつぶしボタンにする。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const board = source('../app/BoardClient.tsx');
const css = source('../app/globals.css');
const mobile = source('../mobile/src/components/request-form.tsx');

assert.match(board, /className=\{`request-more\$\{requestDetail \? ' is-open' : ''\}`\}/);
assert.match(board, /aria-expanded=\{requestDetail\}/);
assert.match(board, /requestDetail \? '閉じる' : '開く'/);
assert.doesNotMatch(board, /\{!requestDetail && <button type="button" className="request-more"/);

assert.match(css, /\.request-more \{[^}]*background:#1e3a5f;/);
assert.match(css, /\.request-more \{[^}]*border-radius:12px;/);
assert.match(css, /\.request-more \{[^}]*min-height:56px;/);
assert.match(css, /\.request-more:hover \{ background:#173250; \}/);
assert.match(css, /\.request-more b \{[^}]*color:#fff;/);
assert.match(css, /\.request-more small \{[^}]*color:#d7e6f7;/);
assert.doesNotMatch(css, /\.request-more \{[^}]*border:1px dashed/);
assert.match(css, /\.modal \.form > \*, \.modal \.form label, \.modal fieldset, \.modal \.request-detail \{ min-width:0; max-width:100%; \}/);

assert.match(mobile, /詳しく書く/);
assert.match(mobile, /業種・予算・期限・写真/);
assert.doesNotMatch(mobile, /投稿ルール|任意|上限なし/);
assert.match(mobile, /description\.slice\(0, textLimit\)/);
assert.match(mobile, /detail \? '閉じる' : '開く'/);
assert.match(mobile, /moreButton: \{[^}]*backgroundColor: '#1E3A5F'/);
assert.match(mobile, /moreTitle: \{ color: '#FFFFFF'/);
assert.match(mobile, /moreHint: \{ color: '#D7E6F7'/);
assert.doesNotMatch(mobile, /詳しく書く（業種・予算・期限・写真は任意）/);

console.log('PASS 詳しく書くは紺の塗りつぶしボタンで、開閉できる');
