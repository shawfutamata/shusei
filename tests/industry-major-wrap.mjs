// 業種の大分類は横スクロールせず画面内に折り返し、選んだら詳細へ送る。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mobile = readFileSync(resolve('mobile/src/components/mobile-industry-picker.tsx'), 'utf8');
const search = readFileSync(resolve('mobile/src/app/search.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');
const web = readFileSync(resolve('app/IndustryPicker.tsx'), 'utf8');

assert.doesNotMatch(mobile, /ScrollView horizontal/);
assert.match(mobile, /flexWrap: 'wrap'/);
assert.match(mobile, /setSlideRequest/);
assert.match(mobile, /scrollTo/);
assert.match(mobile, /選んだ業種は切り替えても残ります/);
assert.match(search, /wrapRow/);
assert.match(css, /\.industry-major-picker \{[^}]*flex-wrap:wrap/);
assert.doesNotMatch(css, /\.industry-major-picker \{[^}]*overflow-x:auto/);
assert.match(css, /\.subindustry-filter \{[^}]*flex-wrap:wrap/);
assert.match(web, /scrollIntoView/);
assert.match(web, /選んだ業種は切り替えても残ります/);
