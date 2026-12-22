export const recommendationPurposes = {
  collaboration: '協業する企業を探す',
  customer: 'お客様を探す',
} as const;
export type RecommendationPurpose = keyof typeof recommendationPurposes;
export type RecommendationKeywords = Record<RecommendationPurpose, string[]>;
export const MAX_KEYWORDS_LENGTH = 160;
export const MAX_KEYWORDS_COUNT = 8;
export const emptyRecommendationKeywords: RecommendationKeywords = { collaboration: [], customer: [] };

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function parseList(raw: string): string[] {
  return [...new Set(raw
    .split(/[、,，\r\n]+/u)
    .map(normalize)
    .filter(Boolean))];
}

export function parseRecommendationKeywords(raw: unknown): RecommendationKeywords | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fields = raw as Record<string, unknown>;
  if (Object.keys(fields).length !== 2 || typeof fields.collaboration !== 'string' || typeof fields.customer !== 'string') return null;
  if (fields.collaboration.length > MAX_KEYWORDS_LENGTH || fields.customer.length > MAX_KEYWORDS_LENGTH) return null;
  const collaboration = parseList(fields.collaboration);
  const customer = parseList(fields.customer);
  if ([collaboration, customer].some(list => list.length > MAX_KEYWORDS_COUNT || list.join('、').length > MAX_KEYWORDS_LENGTH)) return null;
  return { collaboration, customer };
}

export function readRecommendationKeywords(raw: unknown): RecommendationKeywords {
  if (typeof raw !== 'string' || raw.length > 2000) return emptyRecommendationKeywords;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return emptyRecommendationKeywords;
    const fields = value as Record<string, unknown>;
    if (!Array.isArray(fields.collaboration) || !Array.isArray(fields.customer) ||
        ![...fields.collaboration, ...fields.customer].every(x => typeof x === 'string')) return emptyRecommendationKeywords;
    return parseRecommendationKeywords({ collaboration: fields.collaboration.join('、'), customer: fields.customer.join('、') }) ?? emptyRecommendationKeywords;
  } catch {
    return emptyRecommendationKeywords;
  }
}

/** A single registered phrase can match. Only text already visible in the posted request is used. */
export function matchingRecommendationKeyword(
  request: { title: string; description: string; industryTags: readonly string[]; keywords?: readonly string[] },
  prefs: RecommendationKeywords,
): string | undefined {
  const text = [request.title, request.description, ...request.industryTags, ...(request.keywords ?? [])].map(normalize);
  return [...prefs.collaboration, ...prefs.customer].find(keyword => keyword && text.some(field => field.includes(keyword)));
}
