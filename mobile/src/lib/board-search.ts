/** 案件・会員のキーワード検索。Web・アプリ・APIで同じ判定を使う。 */

const SMALL_KANA: Record<string, string> = {
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お',
  っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ',
  ゕ: 'か', ゖ: 'け',
};

const BUDGET_BAND_LABELS: Record<string, string> = {
  under50: '〜50万円',
  m50to100: '50〜100万円',
  m100to300: '100〜300万円',
  m300to1000: '300〜1,000万円',
  over1000: '1,000万円以上',
  monthly: '月額・継続',
  negotiable: '応相談',
};

export type RequestSearchItem = {
  title: string;
  description: string;
  area?: string;
  industryTags?: readonly string[] | string;
  keywords?: readonly string[] | string;
  authorName?: string;
  authorCompany?: string;
  authorBusinessArea?: string;
  authorVenue?: string;
  authorPositionTitle?: string;
  budgetLabel?: string;
  budgetBand?: string;
  budgetBandLabel?: string;
};

export type MemberSearchItem = {
  displayName?: string;
  nameKana?: string;
  company?: string;
  companyKana?: string;
  positionTitle?: string;
  venue?: string;
  businessArea?: string;
  primaryIndustry?: string;
  industries?: readonly string[];
  notifyIndustries?: readonly string[];
  companyPr?: string;
  recommendationKeywords?: string;
};

function chars(value: string) {
  return Array.from(value);
}

function asTextList(value: readonly string[] | string | undefined) {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string');
      } catch { /* 配列でなければ、書いた文字そのものを探す */ }
    }
    return [trimmed];
  }
  return [];
}

function kataToHira(value: string) {
  return value.replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/** ヴァ行は、古い書き方のバ行と同じ音として扱う。 */
function foldVu(value: string) {
  return value
    .replace(/ゔ[ぁあ]/g, 'ば')
    .replace(/ゔ[ぃい]/g, 'び')
    .replace(/ゔ[ぇえ]/g, 'べ')
    .replace(/ゔ[ぉお]/g, 'ぼ')
    .replace(/ゔゃ/g, 'びゃ')
    .replace(/ゔゅ/g, 'びゅ')
    .replace(/ゔょ/g, 'びょ')
    .replace(/ゔ/g, 'ぶ');
}

function stripDakuten(value: string) {
  return value.normalize('NFD').replace(/[\u3099\u309A]/g, '').normalize('NFC').replace(/[゛゜]/g, '');
}

function foldSmallKana(value: string) {
  return value.replace(/[ぁぃぅぇぉっゃゅょゎゕゖ]/g, (ch) => SMALL_KANA[ch] ?? ch);
}

function stripMarks(value: string) {
  // 長音・ハイフン・中黒・カッコは、入れる人と入れない人がいるので落とす。
  return value.replace(/[ーｰ\-−‐‑‒–—―]/g, '').replace(/[^\p{Letter}\p{Number}]+/gu, '');
}

/** 画面の見た目に近い正規化。全角半角と大文字小文字だけ揃える。 */
export function normalizeSearchRaw(value: string) {
  return value.normalize('NFKC').toLowerCase();
}

/**
 * 表記ゆれを吸収した検索用の文字列。
 * 濁点落としは短い語で誤爆しやすいので、必要なときだけ掛ける。
 */
export function normalizeSearchText(value: string, options: { dakuten?: boolean } = {}) {
  let text = kataToHira(normalizeSearchRaw(value));
  text = foldVu(text);
  if (options.dakuten) text = stripDakuten(text);
  text = foldSmallKana(text);
  return stripMarks(text);
}

export function splitSearchKeywords(keyword: string) {
  return normalizeSearchRaw(keyword).split(/[\s\u3000、,，]+/u).map((part) => part.trim()).filter(Boolean);
}

function withinEditDistance1(left: string, right: string) {
  const a = chars(left);
  const b = chars(right);
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diffs = 0;
    for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i] && ++diffs > 1) return false;
    return true;
  }
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      j += 1;
    }
  }
  return true;
}

function fuzzyIncludes(haystack: string, needle: string) {
  const hay = chars(haystack);
  const n = chars(needle).length;
  if (n < 4 || hay.length === 0) return false;
  for (let len = n - 1; len <= n + 1; len += 1) {
    if (len < 1 || len > hay.length) continue;
    for (let i = 0; i + len <= hay.length; i += 1) {
      if (withinEditDistance1(hay.slice(i, i + len).join(''), needle)) return true;
    }
  }
  return false;
}

function scoreTokenAgainstField(field: string, token: string) {
  if (!field || !token) return 0;
  const rawField = normalizeSearchRaw(field);
  const rawToken = normalizeSearchRaw(token);
  if (rawToken && rawField.includes(rawToken)) return 3;

  const looseField = normalizeSearchText(field);
  const looseToken = normalizeSearchText(token);
  if (looseToken && looseField.includes(looseToken)) return 2;

  // 2文字以下は「は」が「ば」「ぱ」まで拾うので、濁点ゆれもあいまい一致もしない。
  const tokenLen = chars(looseToken).length;
  if (tokenLen >= 3) {
    const dakutenField = normalizeSearchText(field, { dakuten: true });
    const dakutenToken = normalizeSearchText(token, { dakuten: true });
    if (dakutenToken && dakutenField.includes(dakutenToken)) return 2;
    if (tokenLen >= 4 && (fuzzyIncludes(dakutenField, dakutenToken) || fuzzyIncludes(looseField, looseToken))) return 1;
  }
  return 0;
}

function scoreToken(fields: readonly string[], token: string) {
  let best = 0;
  for (const field of fields) {
    best = Math.max(best, scoreTokenAgainstField(field, token));
    if (best === 3) return 3;
  }
  return best;
}

/** 0は不一致。3がそのままの部分一致、2が表記ゆれ、1が1文字違い。 */
export function scoreSearchFields(fields: readonly string[], keyword: string) {
  const tokens = splitSearchKeywords(keyword);
  if (!tokens.length) return 3;
  let min = 3;
  for (const token of tokens) {
    const compact = normalizeSearchText(token);
    // 記号だけの語は検索条件にしない。
    if (!compact && !normalizeSearchRaw(token).replace(/[^\p{Letter}\p{Number}]+/gu, '')) continue;
    const score = scoreToken(fields, token);
    if (score === 0) return 0;
    min = Math.min(min, score);
  }
  return min;
}

export function matchesSearchFields(fields: readonly string[], keyword: string) {
  return scoreSearchFields(fields, keyword) > 0;
}

export function requestSearchFields(item: RequestSearchItem) {
  const bandLabel = item.budgetBandLabel || (item.budgetBand ? BUDGET_BAND_LABELS[item.budgetBand] ?? '' : '');
  return [
    item.title,
    item.description,
    item.area ?? '',
    item.authorName ?? '',
    item.authorCompany ?? '',
    item.authorBusinessArea ?? '',
    item.authorVenue ?? '',
    item.authorPositionTitle ?? '',
    item.budgetLabel ?? '',
    item.budgetBand ?? '',
    bandLabel,
    ...asTextList(item.industryTags),
    ...asTextList(item.keywords),
  ].filter(Boolean);
}

export function memberSearchFields(item: MemberSearchItem) {
  return [
    item.displayName ?? '',
    item.nameKana ?? '',
    item.company ?? '',
    item.companyKana ?? '',
    item.positionTitle ?? '',
    item.venue ?? '',
    item.businessArea ?? '',
    item.primaryIndustry ?? '',
    item.companyPr ?? '',
    item.recommendationKeywords ?? '',
    ...(item.industries ?? []),
    ...(item.notifyIndustries ?? []),
  ].filter(Boolean);
}

export function scoreRequestKeyword(item: RequestSearchItem, keyword: string) {
  return scoreSearchFields(requestSearchFields(item), keyword);
}

export function matchesRequestKeyword(item: RequestSearchItem, keyword: string) {
  return scoreRequestKeyword(item, keyword) > 0;
}

export function scoreMemberKeyword(item: MemberSearchItem, keyword: string) {
  return scoreSearchFields(memberSearchFields(item), keyword);
}

export function matchesMemberKeyword(item: MemberSearchItem, keyword: string) {
  return scoreMemberKeyword(item, keyword) > 0;
}
