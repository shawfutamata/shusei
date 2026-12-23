// 案件詳細の写真は横幅いっぱいに出し、見切れずに全体が見え、タップで拡大できること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mobile = readFileSync(resolve('mobile/src/app/request/[id].tsx'), 'utf8');
const detailPhoto = readFileSync(resolve('mobile/src/components/detail-photo.tsx'), 'utf8');
const viewer = readFileSync(resolve('mobile/src/components/image-viewer.tsx'), 'utf8');
const card = readFileSync(resolve('mobile/src/components/request-card.tsx'), 'utf8');
const web = readFileSync(resolve('app/BoardClient.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(mobile, /DetailPhoto/);
assert.match(detailPhoto, /contentFit="contain"/);
assert.match(detailPhoto, /width: '100%'/);
assert.match(detailPhoto, /aspectRatio: ratio/);
assert.doesNotMatch(mobile, /width: 220, height: 146/);
assert.doesNotMatch(mobile, /ScrollView horizontal/);
assert.match(mobile, /ImageViewer/);
assert.match(mobile, /タップで拡大/);
assert.match(viewer, /contentFit="contain"/);
assert.match(viewer, /閉じる/);
assert.match(card, /contentFit="cover"/);
assert.match(web, /setDetailPhoto/);
assert.match(web, /need-photo-viewer/);
assert.match(web, /タップで拡大/);
assert.match(css, /\.need-photo \{[^}]*width:100%/);
assert.match(css, /\.need-photo \{[^}]*object-fit:contain/);
assert.doesNotMatch(css, /\.need-photo \{[^}]*object-fit:cover/);
assert.doesNotMatch(css, /\.need-photo \{[^}]*aspect-ratio:4\/3/);
assert.match(css, /\.need-gallery \{ display:grid; gap:10px; \}/);
assert.match(css, /\.need-photo-viewer/);
assert.match(css, /\.board-listing-card \.need-thumb-mini \{[^}]*object-fit:cover/);
