// 案件本文に貼られた http / https のURLだけを拾う。
// 末尾の句読点や、対応しない閉じ括弧はURLに含めない。

export type HttpUrlPart = { kind: 'text'; value: string } | { kind: 'url'; value: string };

const TRAILING_PUNCT = new Set(['.', ',', ';', ':', '!', '?', '。', '、', '．', '，', '！', '？', '"', "'", '”', '’']);
const TRAILING_CLOSE = new Set(['」', '』', '】', '〉', '》', '）', '］', '｝']);

function isUrlStop(ch: string) {
  const code = ch.charCodeAt(0);
  if (code <= 32) return true;
  if (ch === '<' || ch === '>' || ch === '"' || ch === "'" || ch === '`') return true;
  if (code >= 0x3000 && code <= 0x9fff) return true;
  if (code >= 0xff00 && code <= 0xffef) return true;
  return false;
}

function countChar(value: string, target: string) {
  let count = 0;
  for (const ch of value) if (ch === target) count += 1;
  return count;
}

export function trimHttpUrl(raw: string) {
  let url = raw;
  while (url.length > 0) {
    const last = url[url.length - 1];
    if (TRAILING_PUNCT.has(last) || TRAILING_CLOSE.has(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')' && countChar(url, ')') > countChar(url, '(')) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ']' && countChar(url, ']') > countChar(url, '[')) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === '}' && countChar(url, '}') > countChar(url, '{')) {
      url = url.slice(0, -1);
      continue;
    }
    break;
  }
  return url;
}

export function isSafeHttpUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function splitHttpUrls(text: string): HttpUrlPart[] {
  const parts: HttpUrlPart[] = [];
  const scheme = /https?:\/\//gi;
  let last = 0;
  let match = scheme.exec(text);
  while (match) {
    const start = match.index;
    if (start > last) parts.push({ kind: 'text', value: text.slice(last, start) });
    let end = start + match[0].length;
    while (end < text.length && !isUrlStop(text[end])) end += 1;
    const raw = text.slice(start, end);
    const url = trimHttpUrl(raw);
    if (isSafeHttpUrl(url)) {
      parts.push({ kind: 'url', value: url });
      last = start + url.length;
    } else {
      parts.push({ kind: 'text', value: raw || match[0] });
      last = start + (raw || match[0]).length;
    }
    scheme.lastIndex = last;
    match = scheme.exec(text);
  }
  if (last < text.length) parts.push({ kind: 'text', value: text.slice(last) });
  return parts.length ? parts : [{ kind: 'text', value: text }];
}

// Ads support a deliberately small Markdown link subset [label](http(s)://...).
// No HTML interpretation; plain HTTP(S) URLs retain their existing behavior.
// Broken or unsafe labeled links remain literal text.
export type AdDescriptionPart = { kind: 'text'; value: string } | { kind: 'url'; value: string; label: string };

function isOfficialStoreUrl(os: string, url: string): boolean {
  // Canonical HTTPS only; URL parser normalization must not conceal an
  // unexpected hostname, explicit port, credentials, or path.
  if (os === 'iPhone') {
    return /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/(?:[a-zA-Z0-9%-]+\/)?id[0-9]+(?:\?[a-zA-Z0-9%_.~=&-]+)?$/.test(url);
  }
  if (!/^https:\/\/play\.google\.com\/store\/apps\/details\?[a-zA-Z0-9%_.~=&-]+$/.test(url)) return false;
  const id = new URL(url).searchParams.getAll('id');
  return id.length === 1 && /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(id[0]);
}

export function splitAdDescriptionLinks(text: string): AdDescriptionPart[] {
  const parts: AdDescriptionPart[] = [];
  const appendPlain = (value: string) => {
    if (!value) return;
    const appendUrls = (plainText: string) => {
      if (!plainText) return;
      for (const part of splitHttpUrls(plainText)) {
        parts.push(part.kind === 'url' ? { ...part, label: part.value } : part);
      }
    };
    // Recognize only explicit OS + arrow store pairs. Keep the original data
    // plain, so previously distributed app builds do not expose Markdown.
    const storePair = /^(iPhone|Android)をお持ちの方\r?\n→ (https:\/\/[^\s<>"'`\\]+)(?=\r?$)/gm;
    let offset = 0;
    for (const pair of value.matchAll(storePair)) {
      const url = pair[2];
      if (!isOfficialStoreUrl(pair[1], url)) continue;
      const urlStart = pair.index + pair[0].length - url.length;
      appendUrls(value.slice(offset, urlStart));
      parts.push({ kind: 'url', value: url, label: 'アプリをダウンロード' });
      offset = urlStart + url.length;
    }
    appendUrls(value.slice(offset));
  };
  const marker = /\[([^\[\]\r\n]{1,200})\]\(/g;
  let cursor = 0;
  let match = marker.exec(text);
  while (match) {
    const start = marker.lastIndex;
    let end = start;
    let depth = 1;
    for (; end < text.length; end += 1) {
      const ch = text[end];
      if (ch === '\r' || ch === '\n') break;
      if (ch === '(') depth += 1;
      if (ch === ')' && --depth === 0) break;
    }
    if (depth === 0) {
      appendPlain(text.slice(cursor, match.index));
      const url = text.slice(start, end);
      const label = match[1];
      if (label.trim() && !/[\s<>"'\x60\\]/.test(url) && isSafeHttpUrl(url)) {
        parts.push({ kind: 'url', value: url, label });
      } else {
        parts.push({ kind: 'text', value: text.slice(match.index, end + 1) });
      }
      cursor = end + 1;
      marker.lastIndex = cursor;
    }
    match = marker.exec(text);
  }
  appendPlain(text.slice(cursor));
  return parts.length ? parts : [{ kind: 'text', value: text }];
}

/** Plain display for ad previews/cards; never put interactive links inside their click targets. */
export function adDescriptionPreview(text: string): string {
  return splitAdDescriptionLinks(text).map(part => part.kind === 'url' ? part.label : part.value).join('');
}
