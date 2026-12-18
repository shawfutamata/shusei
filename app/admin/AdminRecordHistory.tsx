'use client';

import { useEffect, useState } from 'react';

type Action = 'correct' | 'hide' | 'restore';
type HistoryEntry = { id: number; createdAt: string; actorId: string; action: Action; reason: string; correction: string };
type HistoryPage = { ref: string; available: boolean; hidden: boolean; rows: HistoryEntry[]; nextBefore: number | null };
const LABEL: Record<Action, string> = { correct: '訂正を追加', hide: '台帳の一覧から非表示', restore: '台帳の一覧に戻す' };
const TIME = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });

export default function AdminRecordHistory({ kind, id, onChange }: { kind: string; id: string; onChange?: () => void }) {
  const endpoint = `/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/history`;
  const [data, setData] = useState<HistoryPage | null>(null);
  const [reason, setReason] = useState('');
  const [correction, setCorrection] = useState('');
  const [action, setAction] = useState<Action>('correct');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error();
        return await response.json() as HistoryPage;
      })
      .then(setData)
      .catch(() => { if (!controller.signal.aborted) setError('訂正履歴を読み込めませんでした。'); });
    return () => controller.abort();
  }, [endpoint, reload]);

  async function loadOlder() {
    if (!data?.nextBefore || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`${endpoint}?before=${data.nextBefore}`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const more = await response.json() as HistoryPage;
      if (more.ref !== data.ref) {
        setError('原本が変わりました。記録を開き直してください。');
        return;
      }
      setData({ ...more, rows: [...data.rows, ...more.rows] });
    } catch { setError('以前の訂正履歴を読み込めませんでした。'); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!data?.available || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, reason, correction: action === 'correct' ? correction : '', ref: data.ref }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        if (response.status === 409) setReload(value => value + 1);
        setError(payload?.error ?? '訂正履歴を保存できませんでした。');
        return;
      }
      setSuccess('原本を変えずに履歴に追加しました。');
      setReason('');
      setCorrection('');
      setAction('correct');
      setReload(value => value + 1);
      onChange?.();
    } catch {
      setError('保存結果を確認できませんでした。再度送信する前に履歴を確認してください。');
      setReload(value => value + 1);
    } finally { setBusy(false); }
  }

  return <section className="admin-record-form" aria-label="訂正と表示履歴">
    <h3 style={{ margin: 0 }}>訂正と表示履歴</h3>
    <p className="admin-record-note" style={{ margin: 0 }}>変更するのはこの管理台帳の表示だけです。原本・配信・抽選・会員画面・集計・再処理には影響しません。認証情報や不要な個人情報は入力しないでください。</p>
    {error && <p role="alert" className="admin-record-error">{error}</p>}
    {success && <p role="status" style={{ margin: 0 }}>{success}</p>}
    {!data && !error && <p role="status">履歴を読み込んでいます…</p>}
    {data && !data.available && <p>訂正履歴はこの環境ではまだ使えません。</p>}
    {data?.available && <>
      <p style={{ margin: 0 }}>一覧の状態：{data.hidden ? '非表示' : '表示'}</p>
      {data.rows.length > 0 && <ol className="admin-list" style={{ margin: 0 }}>
        {data.rows.map(entry => <li key={entry.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4 }}>
          <strong>{LABEL[entry.action]}</strong>
          <p className="admin-meta" style={{ margin: 0 }}>日時：{TIME.format(new Date(entry.createdAt))}　操作担当ID：{entry.actorId}</p>
          <p style={{ margin: 0, overflowWrap: 'anywhere' }}>理由：{entry.reason}</p>
          {entry.correction && <p className="admin-body" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>訂正内容：{entry.correction}</p>}
        </li>)}
      </ol>}
      {data.nextBefore && <button type="button" disabled={busy} onClick={() => void loadOlder()}>以前の履歴を表示</button>}
      <label>操作
        <select aria-label="操作" value={action} disabled={busy} onChange={event => setAction(event.target.value as Action)}>
          <option value="correct">{LABEL.correct}</option>
          {data.hidden ? <option value="restore">{LABEL.restore}</option> : <option value="hide">{LABEL.hide}</option>}
        </select>
      </label>
      <label>理由（必須）
        <textarea rows={2} style={{ minHeight: 58 }} value={reason} onChange={event => setReason(event.target.value)} maxLength={400} disabled={busy} />
      </label>
      {action === 'correct' && <label>訂正内容（必須）
        <textarea rows={3} style={{ minHeight: 80 }} value={correction} onChange={event => setCorrection(event.target.value)} maxLength={2000} disabled={busy} />
      </label>}
      <div className="admin-record-actions">
        <button type="button" className="is-primary" disabled={busy || reason.trim().length < 3 || (action === 'correct' && !correction.trim())}
          onClick={() => void save()}>{busy ? '処理中…' : LABEL[action]}</button>
      </div>
    </>}
  </section>;
}
