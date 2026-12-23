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
