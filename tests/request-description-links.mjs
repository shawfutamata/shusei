// 案件詳細の本文に貼られた http / https を、青字のリンクとして開けること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mobile = readFileSync(resolve('mobile/src/app/request/[id].tsx'), 'utf8');
const web = readFileSync(resolve('app/BoardClient.tsx'), 'utf8');
const linkified = readFileSync(resolve('app/LinkifiedText.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(mobile, /LinkifiedBody/);
assert.match(mobile, /splitHttpUrls/);
assert.match(mobile, /Linking\.openURL\(part\.value\)/);
assert.match(mobile, /accessibilityRole="link"/);
assert.match(mobile, /textDecorationLine: 'underline'/);
assert.match(web, /<LinkifiedText text=\{selected\.description\} \/>/);
assert.match(linkified, /target="_blank"/);
assert.match(linkified, /rel="noopener noreferrer"/);
assert.match(css, /\.need-detail a\.need-body-link \{[^}]*text-decoration:underline/);
