// 広告枠の選択で、残り枠と総枠数が同じ場所で読めること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { adSlotRemainLabel } from '../mobile/src/lib/ad-slot-remain.ts';
import { adSlotRemainLabel as webAdSlotRemainLabel } from '../app/ad-options.ts';

assert.equal(adSlotRemainLabel(9, 10), '残り 9枠 / 全10枠');
assert.equal(adSlotRemainLabel(3, 3), '残り 3枠 / 全3枠');
assert.equal(adSlotRemainLabel(0, 10), 'ただいま満枠です');
assert.equal(adSlotRemainLabel(undefined, 3), 'ただいま満枠です');
assert.equal(webAdSlotRemainLabel(9, 10), adSlotRemainLabel(9, 10));

const mobile = readFileSync(resolve('mobile/src/components/ad-sheet.tsx'), 'utf8');
const web = readFileSync(resolve('app/BoardClient.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(mobile, /adSlotRemainLabel\(first\?\.remaining, item\.slots\)/);
assert.doesNotMatch(mobile, /placeSlots/);
assert.doesNotMatch(mobile, /\{item\.slots\}枠/);
assert.match(web, /adSlotRemainLabel\(firstOpen\.remaining, item\.slots\)/);
assert.doesNotMatch(web, /<em>\{item\.slots\}枠<\/em>/);
assert.doesNotMatch(css, /\.ad-placement-copy b em \{[^}]*background:#1478d6/);
