'use client';

import { useEffect, useState } from 'react';
import AdminMediaCleanupStatus from './AdminMediaCleanupStatus';

type Entry = {
  id: string; recordedAt: string; actorId: string; operation: string;
  kind: string; targetRef: string; outcome: string;
};
const actions: Record<string, string> = {
  update: '変更', delete: '削除', invalidate: '無効化', media_replace: '添付を差し替え', media_delete: '添付を削除',
  create: '作成', restore: '復元', publish: '公開状態に変更', import: '取り込み',
  schedule: '予約・設定の更新', cancel_schedule: '予約・設定の取消', manual_run: '手動で実行',
};
const outcomes: Record<string, string> = { started: '結果未記録', succeeded: '完了', not_confirmed: '完了未確認', cleanup_pending: 'ファイル消去待ち' };
const time = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Tokyo' });

export default function AdminRecordAudit() {
  const [result, setResult] = useState<{ rows: Entry[]; missing: boolean } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    fetch('/api/admin/record-audit', { signal: control.signal, cache: 'no-store' })
      .then(response => { if (!response.ok) throw Error(); return response.json(); })
      .then(data => setResult(data as { rows: Entry[]; missing: boolean }))
      .catch(() => { if (!control.signal.aborted) setError(true); });
    return () => control.abort();
  }, []);

  return <section aria-label="操作履歴" className="admin-records">
    <h2>操作履歴</h2>
    <p className="admin-record-note">直近100件。担当者・日時・対象・結果のみ。本文や認証情報は記録しません。</p>
    {error ? <p role="alert">操作履歴を読み込めませんでした。</p> : !result ? <p role="status">読み込み中…</p> :
      result.missing ? <p role="status">操作履歴の保存先は未準備です。対象の変更は実行できません。</p> :
      !result.rows.length ? <p>操作はまだありません。</p> : <ul className="admin-list">
        {result.rows.map(row => <li key={row.id}>
          <div className="admin-row-top"><b>{actions[row.operation] ?? row.operation}</b><span>{outcomes[row.outcome] ?? row.outcome}</span></div>
          <p className="admin-meta"><span>{time.format(new Date(row.recordedAt))} JST</span><span>担当：{row.actorId}</span><span>対象：{row.kind} / {row.targetRef.slice(0, 12)}</span></p>
        </li>)}
      </ul>}
    <AdminMediaCleanupStatus />
  </section>;
}
