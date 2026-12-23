// 案件本文の http / https だけをリンクにし、末尾の句読点や閉じ括弧は含めないこと。
import assert from 'node:assert/strict';
import { splitHttpUrls as splitMobile } from '../mobile/src/lib/http-url-text.ts';
import { splitHttpUrls as splitWeb } from '../app/http-url-text.ts';

function urls(parts) {
  return parts.filter((part) => part.kind === 'url').map((part) => part.value);
}

const samples = [
  ['詳細は https://example.com/path です', ['https://example.com/path']],
  ['見て http://example.com/a。次', ['http://example.com/a']],
  ['（https://example.com/foo）', ['https://example.com/foo']],
  ['https://example.com/foo.', ['https://example.com/foo']],
  ['https://example.com/foo)', ['https://example.com/foo']],
  ['https://en.wikipedia.org/wiki/Rust_(programming_language)', ['https://en.wikipedia.org/wiki/Rust_(programming_language)']],
  ['javascript:alert(1) と www.example.com', []],
  ['HTTPS://Example.com/A', ['HTTPS://Example.com/A']],
];

for (const [text, expected] of samples) {
  assert.deepEqual(urls(splitMobile(text)), expected, text);
  assert.deepEqual(urls(splitWeb(text)), expected, text);
}

assert.equal(splitMobile('https://example.com/foo.').map((part) => part.value).join(''), 'https://example.com/foo.');
assert.equal(splitWeb('（https://example.com/foo）').map((part) => part.value).join(''), '（https://example.com/foo）');
