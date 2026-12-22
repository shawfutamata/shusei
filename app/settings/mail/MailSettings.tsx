'use client';
/* eslint-disable @next/next/no-html-link-for-pages -- 設定画面ではRSCの先読みを使わず通常遷移する。 */
import { useEffect, useState } from 'react';
import { serviceName } from '@/app/brand';
import BrandMark from '@/app/BrandMark';
import '@/app/line.css';
import styles from '@/app/settings/line/LineSettings.module.css';

type Prefs = { newsletter: boolean; message: boolean; request: boolean; offer: boolean };

const rows: { key: keyof Prefs; title: string; note: string }[] = [
  { key: 'newsletter', title: 'お知らせ・メルマガ', note: '新しい機能のご案内や、運営からのお知らせ' },
  { key: 'message', title: 'メッセージ受信メール', note: '会員からメッセージが届いたとき' },
  { key: 'request', title: '新着案件マッチングメール', note: '希望した業種の案件が投稿されたとき' },
  { key: 'offer', title: 'オファー通知メール', note: '自分の投稿や広告にオファーが届いたとき' },
];

export default function MailSettings() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState<Prefs | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/mail/settings', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as Prefs & { error?: string };
        if (!response.ok) throw new Error(data.error || '設定を読み込めませんでした。');
        if (!controller.signal.aborted) { setPrefs(data); setSaved(data); }
      })
      .catch((reason) => {
        if (!controller.signal.aborted && reason?.name !== 'AbortError') setError(reason instanceof Error ? reason.message : '通信できませんでした。');
      });
    return () => controller.abort();
  }, []);

  const dirty = Boolean(prefs && saved && rows.some((row) => prefs[row.key] !== saved[row.key]));

  async function save() {
    if (!prefs || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/mail/settings', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(prefs),
      });
      const data = await response.json() as Prefs & { error?: string };
      if (!response.ok) throw new Error(data.error || '保存できませんでした。');
      setPrefs(data); setSaved(data); setMessage('メールの受け取り方を保存しました。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '通信できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return <main className={`line-settings-page ${styles.page}`}>
    <header className={styles.bar}><a className={styles.brand} href="/"><BrandMark /><b>{serviceName}</b></a></header>
    <div className={styles.body}>
      <a className="page-back" href="/?tab=mypage" aria-label="戻る">‹</a>
      <div className={styles.header}>
        <p>MAIL</p>
        <h1>メール配信設定</h1>
        <span>受け取りたいメールだけをオンにできます。本人確認のコードは、ここをオフにしても届きます。</span>
      </div>
      {(error || message) && <p role={error ? 'alert' : 'status'} className={`line-feedback ${styles.feedback} ${error ? 'line-error' : 'line-status'}`}>{error || message}</p>}
      {!prefs ? <div className={styles.loading} role="status">{error ? 'ページを読み直してお試しください。' : '設定を読み込み中…'}</div> : <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <fieldset disabled={busy}>
          <legend className={styles.legend}>受け取るメール</legend>
          {rows.map((row) => <label key={row.key} className={`${styles.choice} ${prefs[row.key] ? styles.selected : ''}`}>
            <input type="checkbox" checked={prefs[row.key]} onChange={(event) => setPrefs({ ...prefs, [row.key]: event.target.checked })} />
            <span><b>{row.title}</b><small>{row.note}</small></span>
          </label>)}
        </fieldset>
        {dirty && <p className={styles.draftNotice} role="status">変更はまだ保存されていません。</p>}
        <button type="submit" className="line-button" disabled={busy || !dirty}>{busy ? '保存しています…' : 'この内容で保存する'}</button>
        <p className={styles.small}>お知らせ・メルマガは、届いたメールの「配信を停止する」からも止められます。止めたあとは、この画面でまたオンに戻せます。</p>
      </form>}
      <footer className={styles.footer}>
        <a href="/settings/line">LINE連携の設定</a>
        <a href="/privacy">プライバシーポリシー</a>
      </footer>
    </div>
  </main>;
}
