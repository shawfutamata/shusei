'use client';

import { MAX_REQUEST_KEYWORD_LENGTH, MAX_REQUEST_KEYWORDS, parseRequestKeywords } from './industry-keywords';

/** 投稿フォームの具体キーワード。プロフィールの業種入力と同じく、書いて「追加する」。 */
export default function RequestKeywordField({ selected, draft, error, onDraft, onAdd, onRemove }: {
  selected: string[];
  draft: string;
  error: string;
  onDraft: (value: string) => void;
  onAdd: (value?: string) => void;
  onRemove: (value: string) => void;
}) {
  return <fieldset className="tag-field profile-tag-field request-keyword-field">
    <legend>具体的なキーワード <small>任意・{MAX_REQUEST_KEYWORDS}個まで</small></legend>
    <p>よりマッチング精度を高めるために、具体的なキーワードをご記入ください。読点（、）やカンマで区切っても追加できます。</p>
    <div className="profile-industry-entry">
      <input type="text" value={draft} maxLength={MAX_REQUEST_KEYWORD_LENGTH * 2} placeholder="例：動画制作、採用支援"
        aria-label="具体的なキーワード"
        onChange={(event) => onDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onAdd(event.currentTarget.value); } }} />
      <button type="button" onClick={() => onAdd()}>追加する</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {selected.length > 0 && <div className="selected-industry-list">{selected.map((value) =>
      <button type="button" key={value} onClick={() => onRemove(value)} aria-label={`キーワードから${value}を削除`}>{value} ×</button>)}</div>}
  </fieldset>;
}

export function addRequestKeywords(selected: string[], raw: string): { next: string[]; error: string } {
  const incoming = parseRequestKeywords(raw);
  if (!raw.trim()) return { next: selected, error: 'キーワードを入力してください。' };
  if (!incoming.length) return { next: selected, error: `キーワードは改行せず${MAX_REQUEST_KEYWORD_LENGTH}文字以内で入力してください。` };
  const next = [...selected];
  for (const word of incoming) {
    if (next.some((item) => item.normalize('NFKC').toLowerCase() === word.normalize('NFKC').toLowerCase())) continue;
    if (next.length >= MAX_REQUEST_KEYWORDS) return { next, error: `キーワードは${MAX_REQUEST_KEYWORDS}個までです。` };
    next.push(word);
  }
  return { next, error: '' };
}
