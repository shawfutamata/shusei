// Web とアプリで同じ判定を使う。表示には会員が書いた元の言葉を残す。
export function normalizeIndustryKeyword(value: string) {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

export function industryKeywordMatches(fields: readonly string[], keyword: string) {
  const term = normalizeIndustryKeyword(keyword);
  if (!term || term === 'all') return false;
  return fields.some((field) => {
    const haystack = normalizeIndustryKeyword(field);
    if (haystack === term) return true;
    if (Array.from(term).length < 2) return false;
    // 日本語は部分一致。短い英数字は単語の区切りがあるときだけ当てる。
    if (/^[a-z0-9]+$/.test(term)) return haystack.split(/[^a-z0-9]+/).includes(term);
    return haystack.includes(term);
  });
}

export function hasIndustryControlCharacter(value: string) {
  return Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}

/** 案件に付ける具体キーワード。業種の選択とは別に持ち、検索とおすすめに使う。 */
export const MAX_REQUEST_KEYWORDS = 8;
export const MAX_REQUEST_KEYWORD_LENGTH = 40;

export function parseRequestKeywords(value: unknown): string[] {
  let items: unknown[] = [];
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        items = Array.isArray(parsed) ? parsed : trimmed.split(/[、,，\r\n]+/u);
      } catch {
        items = trimmed.split(/[、,，\r\n]+/u);
      }
    } else {
      items = trimmed.split(/[、,，\r\n]+/u);
    }
  } else if (Array.isArray(value)) {
    items = value;
  }
  const labels = new Map<string, string>();
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (!text || text.length > MAX_REQUEST_KEYWORD_LENGTH || hasIndustryControlCharacter(text)) continue;
    const key = normalizeIndustryKeyword(text);
    if (!key || labels.has(key)) continue;
    labels.set(key, text);
    if (labels.size >= MAX_REQUEST_KEYWORDS) break;
  }
  return [...labels.values()];
}

export function parseIndustryEntries(value: string, maximum: number): string[] | null {
  try {
    const entries: unknown = JSON.parse(value);
    if (!Array.isArray(entries) || entries.length > maximum) return null;
    const labels = new Map<string, string>();
    for (const item of entries) {
      if (typeof item !== 'string' || item.length > 40 || hasIndustryControlCharacter(item)) return null;
      const key = normalizeIndustryKeyword(item);
      if (!key) return null;
      if (!labels.has(key)) labels.set(key, item.trim());
    }
    return [...labels.values()];
  } catch { return null; }
}
