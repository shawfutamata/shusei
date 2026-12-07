'use client';

import { useState, type FormEvent } from 'react';
import {
  MAX_KEYWORDS_COUNT,
  MAX_KEYWORDS_LENGTH,
  parseRecommendationKeywords,
  recommendationPurposes,
  type RecommendationKeywords,
  type RecommendationPurpose,
} from './recommendation-keywords';

export default function RecommendationKeywordSettings({ keywords, onSaved, onRetry, failed }: {
  keywords: RecommendationKeywords | null;
  onSaved: (value: RecommendationKeywords) => void;
  onRetry: () => void;
  failed: boolean;
}) {
  const [purpose, setPurpose] = useState<RecommendationPurpose | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!purpose || !keywords || saving) return;
    const data = { collaboration: keywords.collaboration.join('、'), customer: keywords.customer.join('、'), [purpose]: text };
    if (!parseRecommendationKeywords(data)) {
      setMessage('キーワードは1つの目的につき8個まで入力できます。');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch('/api/recommendation-keywords', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      if (!response.ok) throw Error('save_failed');
      const payload = await response.json() as { keywords: RecommendationKeywords };
      onSaved(payload.keywords);
      setPurpose(null);
      setMessage('登録しました。条件に合う投稿は「おすすめ案件」に表示されます。');
    } catch {
      setMessage('登録できませんでした。入力を残しているので、もう一度お試しください。');
    } finally {
      setSaving(false);
    }
  }

  return <section className="survey-form-card recommendation-keyword-card" id="recommendation-keywords" aria-labelledby="recommendation-keywords-heading">
    <h2 id="recommendation-keywords-heading">何を探していますか？</h2>
    <p className="recommendation-keyword-lead">登録したキーワードに合う募集中の投稿を「おすすめ案件」に表示します。キーワードは他の会員には公開されません。</p>
    {failed ? <button type="button" className="recommend-settings" onClick={onRetry}>登録内容を読み込み直す</button>
      : !keywords ? <p role="status">登録内容を読み込んでいます…</p>
      : !purpose ? <div className="survey-form recommendation-purpose-options" role="group" aria-label="探す目的を選択">
        {(Object.keys(recommendationPurposes) as RecommendationPurpose[]).map((key) => <button
          key={key} type="button" className="recommend-settings"
          onClick={() => { setPurpose(key); setText(keywords[key].join('、')); setMessage(''); }}>
          {recommendationPurposes[key]}{keywords[key].length > 0 && `（登録済み ${keywords[key].length}件）`}
        </button>)}
      </div> : <form className="survey-form" onSubmit={save}>
        <h3>{recommendationPurposes[purpose]}</h3>
        <label>おすすめに出したいキーワード
          <textarea rows={3} maxLength={MAX_KEYWORDS_LENGTH} value={text} disabled={saving}
            placeholder={purpose === 'collaboration' ? '例：動画制作、店舗内装、採用支援、ハラスメント研修' : '例：ECサイト、イベント運営、引っ越し、法人保険'}
            onChange={(event) => setText(event.target.value)} />
        </label>
        <small>読点（、）や改行で区切って最大{MAX_KEYWORDS_COUNT}個。空欄で保存すると、この目的の登録を解除します。</small>
        <button type="submit" className="submit-button" disabled={saving}>{saving ? '保存中…' : 'キーワードを保存'}</button>
        <button type="button" className="recommend-settings" disabled={saving} onClick={() => { setPurpose(null); setMessage(''); }}>目的の選択に戻る</button>
      </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}
