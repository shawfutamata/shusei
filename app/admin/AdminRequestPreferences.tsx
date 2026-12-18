'use client';

import { useEffect, useState } from 'react';

type List = 'viewedIds' | 'favoriteIds';
type PanelState = {
  preferences: { available: boolean; enabled: boolean; revision: number; viewedIds: string[]; favoriteIds: string[] };
  titles: Record<string, string>;
  firstEnabledAt: string | null;
};
const label: Record<List, string> = { viewedIds: '最近見た案件', favoriteIds: 'お気に入り' };

export default function AdminRequestPreferences({ memberId }: { memberId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PanelState | null>(null);
  const [editing, setEditing] = useState<{ list: List; requestId: string; replacement: string; remove: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const endpoint = `/api/admin/members/${encodeURIComponent(memberId)}/request-preferences`;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch(endpoint, { cache: 'no-store' }).then((response) => {
      if (!response.ok) throw new Error('同期の記録を読み込めませんでした。');
      return response.json() as Promise<PanelState>;
    }).then((next) => { if (alive) setData(next); })
      .catch(() => { if (alive) setMessage('同期の記録を読み込めませんでした。'); });
    return () => { alive = false; };
  }, [endpoint, open, reload]);

  async function apply() {
    if (!data || !editing || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: editing.remove ? 'DELETE' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          revision: data.preferences.revision, list: editing.list, requestId: editing.requestId,
          replacementId: editing.replacement.trim(), confirm: editing.remove,
        }),
      });
      if (!response.ok) {
        const payload = await response.json() as { error?: string };
        if (response.status === 409) { setData(null); setEditing(null); setReload((n) => n + 1); }
        throw new Error(payload.error || '変更できませんでした。');
      }
      setData(await response.json() as PanelState);
      setMessage(editing.remove ? '同期の記録を削除しました。' : '同期の記録を差し替えました。');
      setEditing(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '変更を確認できませんでした。');
    } finally { setBusy(false); }
  }

  return <section className="mdetail-block">
    <h3>アプリの案件履歴・お気に入り</h3>
    <p className="mdetail-empty">会員が同期をオンにした記録のみ。案件本体や通知には影響しません。</p>
    {!open
      ? <button type="button" className="admin-btn" onClick={() => setOpen(true)}>同期の記録を表示</button>
      : <>
        {data?.firstEnabledAt && <p className="mdetail-empty">初回同期: {new Date(data.firstEnabledAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}（個別の閲覧日時ではありません）</p>}
        {message && <p className="mdetail-empty" role="status">{message}</p>}
        {!data ? <p className="mdetail-empty">同期の記録を確認しています。 <button type="button" className="admin-btn" onClick={() => { setMessage(''); setReload((n) => n + 1); }}>読み直す</button></p>
          : !data.preferences.available ? <p className="mdetail-empty">アプリの同期は現在停止中です。</p>
          : !data.preferences.enabled ? <p className="mdetail-empty">この会員は同期していません。</p>
          : (Object.keys(label) as List[]).map((list) => <div key={list}>
            <h4>{label[list]}（{data.preferences[list].length}件）</h4>
            {data.preferences[list].length === 0 && <p className="mdetail-empty">記録なし</p>}
            <ul className="mdetail-list is-compact">{data.preferences[list].map((id) => <li key={id}>
              <div className="mdetail-row-top"><b>{data.titles[id] || '案件'}</b></div>
              <p className="admin-meta"><span>案件ID: {id}</span></p>
              {editing?.list === list && editing.requestId === id
                ? <div>
                    {editing.remove
                      ? <p>この会員の{label[list]}から、この案件を削除します。元に戻せません。</p>
                      : <label>変更先の案件ID <input value={editing.replacement} maxLength={100} disabled={busy}
                          onChange={(event) => setEditing({ ...editing, replacement: event.target.value })} /></label>}
                    <button type="button" className="admin-btn" disabled={busy || (!editing.remove && !editing.replacement.trim())} onClick={() => void apply()}>{editing.remove ? '削除を確定' : '差し替えを保存'}</button>{' '}
                    <button type="button" className="admin-btn" disabled={busy} onClick={() => setEditing(null)}>キャンセル</button>
                  </div>
                : <>
                    <button type="button" className="admin-btn" disabled={busy} onClick={() => setEditing({ list, requestId: id, replacement: '', remove: false })}>差し替え</button>{' '}
                    <button type="button" className="admin-btn" disabled={busy} onClick={() => setEditing({ list, requestId: id, replacement: '', remove: true })}>削除</button>
                  </>}
            </li>)}</ul>
          </div>)}
      </>}
  </section>;
}
