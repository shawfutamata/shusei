'use client';

import { useEffect, useState } from 'react';

type Entry = { ref: string; status: string; attempts: number; reason: string;
  failedAt: string; finishedAt: string | null; retryAfter: number };
type Summary = { ready: boolean; counts: Record<string, number>; rows: Entry[] };
const statuses: Record<string, string> = {
  queued: '再試行待ち', working: '確認中', recovered: '消去済み', blocked_referenced: '現役の参照あり',
  manual_required: '手動確認が必要', exhausted: '再試行終了',
};
const explanations: Record<string, string> = {
  completed: 'ファイルを消去しました', already_missing: '実体が残っていないことを確認しました',
  retry_backend: '一時的な処理エラー。次回の再試行を待ちます',
  legacy_or_unknown: '使い回す保存先のため、自動消去せず運用担当が確認します',
  currently_referenced: '使用中のためファイルは消去していません',
  attempt_limit: '処理エラーが続いたため運用担当の確認が必要です',
  lease_expired_unconfirmed: '直前の処理結果を確認できません。運用担当の確認が必要です',
};
const time = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Tokyo' });

export default function AdminMediaCleanupStatus() {
  const [state, setState] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/admin/records/media-cleanup', { signal: abort.signal, cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(); return res.json() as Promise<Summary>; })
      .then(result => { if (!abort.signal.aborted) { setState(result); setError(false); } })
      .catch(() => { if (!abort.signal.aborted) setError(true); });
    return () => abort.abort();
  }, [refresh]);

  return <section aria-label="添付ファイルの消去確認" className="admin-records">
    <h2>添付ファイルの消去確認</h2>
    <p className="admin-record-note">その場で消去できなかったファイルの確認結果です。保存先やファイル名は表示しません。</p>
    <button type="button" className="admin-detail-button" onClick={() => setRefresh(n => n + 1)}>状態を更新する</button>
    {error ? <p role="alert">添付消去の状態を読み込めませんでした。</p>
      : !state ? <p role="status">読み込み中…</p>
        : <>
          {!state.ready && <p role="status">自動再試行の準備ができていません。運用担当に確認してください。</p>}
          <ul className="admin-list">
            {Object.entries(statuses).map(([status, title]) => <li key={status}>{title}：{state.counts[status] ?? 0}件</li>)}
          </ul>
          {state.rows.length > 0 && <ul aria-label="直近の再試行結果" className="admin-list">
            {state.rows.map(row => <li key={row.ref}>
              <div className="admin-row-top"><b>{statuses[row.status] ?? '状態未確認'}</b><span>試行 {row.attempts} 回</span></div>
              <p className="admin-meta"><span>受付：{time.format(new Date(row.failedAt))} JST</span>
                {row.finishedAt && <span>終了：{time.format(new Date(row.finishedAt))} JST</span>}
                {row.status === 'queued' && row.retryAfter > 0 && <span>次回：{time.format(new Date(row.retryAfter))} JST 以降</span>}
                <span>照会番号：{row.ref.slice(0, 12)}</span>
              </p>
              {explanations[row.reason] && <p className="admin-record-note">{explanations[row.reason]}</p>}
            </li>)}
          </ul>}
        </>}
  </section>;
}
