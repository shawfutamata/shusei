import { getIndustryGroup } from '../constants/industries';

export const consultationIndustryLimit = 3;
export const ownIndustryLimit = 6;

export function toggleIndustry(selected: string[], value: string, limit: number): string[] {
  if (selected.includes(value)) return selected.filter((item) => item !== value);
  return selected.length < limit ? [...selected, value] : selected;
}

export function consultationInput(title: string, industries: string[], details: string) {
  const trimmed = title.trim();
  if (trimmed.length < 5 || trimmed.length > 120) {
    return { ok: false, error: '探している人・仕事を5〜120文字で書いてください。' } as const;
  }
  const tags = [...new Set(industries)];
  if (!tags.length || tags.length > consultationIndustryLimit || tags.some((tag) => !getIndustryGroup(tag))) {
    return { ok: false, error: '探している業種を1〜3個選んでください。' } as const;
  }
  return { ok: true, payload: { title: trimmed, industryTags: tags, details: details.trim().slice(0, 800) } } as const;
}

export function customIndustryInput(input: string, selected: string[]) {
  const value = input.trim();
  if (!value) return { ok: false, error: '業種名を入力してください。' } as const;
  if (value.length > 40 || [...value].some((character) => character.charCodeAt(0) < 32)) {
    return { ok: false, error: '業種名は改行せず40文字以内で入力してください。' } as const;
  }
  if (selected.includes(value)) return { ok: false, error: 'その業種は選択済みです。' } as const;
  if (selected.length >= ownIndustryLimit) {
    return { ok: false, error: '業種は6個までです。選択中の業種を外してから追加してください。' } as const;
  }
  return { ok: true, value } as const;
}

export function consultationStatus(status: string, introduced: number): string {
  if (status === 'closed') return '終了';
  return introduced ? `${introduced}人ご紹介` : '運営が探しています';
}
