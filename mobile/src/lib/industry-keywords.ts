// Web and Expo ship separate copies checked by tests/industry-keyword-profile.test.mjs. Keep the member’s original label for display.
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
    // Search Japanese text by substring; short Latin abbreviations require word boundaries.
    if (/^[a-z0-9]+$/.test(term)) return haystack.split(/[^a-z0-9]+/).includes(term);
    return haystack.includes(term);
  });
}

export function hasIndustryControlCharacter(value: string) {
  return Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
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
