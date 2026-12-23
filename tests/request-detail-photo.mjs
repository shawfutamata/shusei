// 案件詳細の写真は横幅いっぱいに出し、タップで拡大できること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mobile = readFileSync(resolve('mobile/src/app/request/[id].tsx'), 'utf8');
const viewer = readFileSync(resolve('mobile/src/components/image-viewer.tsx'), 'utf8');
const web = readFileSync(resolve('app/BoardClient.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(mobile, /width: '100%', aspectRatio: 4 \/ 3/);
assert.doesNotMatch(mobile, /width: 220, height: 146/);
assert.doesNotMatch(mobile, /ScrollView horizontal/);
assert.match(mobile, /ImageViewer/);
assert.match(mobile, /タップで拡大/);
assert.match(viewer, /contentFit="contain"/);
assert.match(viewer, /閉じる/);
assert.match(web, /setDetailPhoto/);
assert.match(web, /need-photo-viewer/);
assert.match(web, /タップで拡大/);
assert.match(css, /\.need-photo \{[^}]*width:100%/);
assert.match(css, /\.need-gallery \{ display:grid; gap:10px; \}/);
assert.match(css, /\.need-photo-viewer/);
