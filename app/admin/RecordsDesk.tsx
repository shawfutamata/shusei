'use client';

import { useEffect, useState } from 'react';
import AdminRecordMedia from './AdminRecordMedia';
import AdminRecordHistory from './AdminRecordHistory';

type KindInfo = {
  key: string; group: string; label: string; note: string; access: string;
  abilities: string; canEdit: boolean; canDelete: boolean; canInvalidate: boolean; supportsHistory?: boolean;
};

type RecordRow = { id: string; title: string; body: string; meta: string[]; history?: { hidden: boolean; corrected: boolean } | null };

type Field = { name: string; label: string; value: string; input: 'text' | 'long' | 'number' | 'bool'; editable: boolean };

type RecordDetail = KindInfo & {
  id: string; deleteWarning: string; invalidateWarning: string; secretsNote: string; fields: Field[]; historyEligible?: boolean;
};

const CHOICES: Record<string, { value: string; label: string }[]> = {
  plan: [{ value: 'free', label: '無料' }, { value: 'standard', label: 'スタンダード' }, { value: 'premium', label: 'プレミアム' }],
  membership_status: [
    { value: 'invited', label: '招待中' }, { value: 'active', label: '利用中' },
    { value: 'past_due', label: '支払い待ち' }, { value: 'canceled', label: '停止' },
  ],
  plan_interval: [{ value: 'month', label: '月払い' }, { value: 'year', label: '年払い' }],
  placement: [{ value: 'banner', label: '画面上部のバナー' }, { value: 'list', label: '掲示板の上位' }],
  kind: [{ value: 'referral', label: '紹介' }, { value: 'self', label: '自社のオファー' }],
  visibility: [{ value: 'public', label: 'みんなに見える' }, { value: 'private', label: '二人だけ' }],
  category: [{ value: 'project', label: '発注先' }, { value: 'collaboration', label: '協業先' }, { value: 'consultation', label: '相談' }],
  work_intent: [{ value: 'seek-work', label: '仕事を探す' }, { value: 'offer-work', label: '仕事を出す' }],
};

function choicesFor(kind: string, name: string, value: string) {
  if (name === 'status' && kind === 'requests') return [{ value: 'open', label: '募集中' }, { value: 'closed', label: '終了' }];
  if (name === 'status' && kind === 'matching-surveys') return [{ value: 'new', label: '候補を探す' }, { value: 'introduced', label: '紹介済み' }, { value: 'closed', label: '終了' }];
  if (name === 'status' && kind === 'feedback') return [{ value: 'new', label: '未読' }, { value: 'done', label: '読んだ' }];
  if (name === 'status' && kind === 'request-reports') return [{ value: 'new', label: '未対応' }, { value: 'done', label: '対応済み' }];
  if (name === 'status' && kind === 'ad-slots') return [{ value: 'reserved', label: '支払い待ち' }, { value: 'active', label: '掲載中' }, { value: 'stopped', label: '停止' }];
  if (name === 'status') return null;
  const list = CHOICES[name];
  if (!list) return null;
  return value && !list.some((item) => item.value === value) ? [...list, { value, label: value }] : list;
}

function boolText(name: string, value: string) {
  const on = value === '1';
  if (name.startsWith('mail_on') || name.startsWith('notify_')) return on ? '受け取る' : '受け取らない';
  return on ? 'はい' : 'いいえ';
}

export function RecordEditor({ kind, id, onClose, onSaved, onHistoryChange, allowDelete = true, embedded = false }: {
  kind: string; id: string; onClose: () => void; onSaved: () => void; onHistoryChange?: () => void; allowDelete?: boolean; embedded?: boolean;
}) {
  const [detail, setDetail] = useState<RecordDetail | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [cleanupPending, setCleanupPending] = useState(false);
  const [confirming, setConfirming] = useState<'delete' | 'invalidate' | ''>('');

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('読み込めませんでした')))
      .then((data) => {
        if (!alive) return;
        const detailData = data as RecordDetail;
        setDetail(detailData);
        setDraft(Object.fromEntries(detailData.fields.map((field) => [field.name, field.value])));
      })
      .catch(() => { if (alive) setError('読み込めませんでした。'); });
    return () => { alive = false; };
  }, [kind, id]);

  async function save() {
    if (!detail || busy) return;
    const fields: Record<string, string> = {};
    for (const field of detail.fields) {
      if (!field.editable) continue;
      if ((draft[field.name] ?? '') !== field.value) fields[field.name] = draft[field.name] ?? '';
    }
    if (!Object.keys(fields).length) return setError('変更はありません。');
    if (kind === 'meeting-operators' && fields.email
      && !window.confirm('この会場の担当権限を新しいメールアドレスに移します。よろしいですか？')) return;
    setBusy('save');
    setError('');
    const response = await fetch(`/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields }),
    }).catch(() => null);
    setBusy('');
    if (!response?.ok) {
      const payload = await response?.json().catch(() => ({})) as { error?: string };
      return setError(payload?.error ?? '保存できませんでした。');
    }
    onSaved();
  }

  async function destroy() {
    setBusy('delete');
    const response = await fetch(`/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }),
    }).catch(() => null);
    setBusy('');
    if (!response?.ok) {
      const payload = await response?.json().catch(() => ({})) as { error?: string };
      setConfirming('');
      return setError(payload?.error ?? '削除できませんでした。');
    }
    const result = await response.json().catch(() => null) as { cleanupPending?: number } | null;
    if (result?.cleanupPending) {
      setConfirming('');
      setCleanupPending(true);
      return;
    }
    onSaved();
  }

  async function invalidate() {
    setBusy('invalidate');
    const response = await fetch(`/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invalidate', confirm: true }),
    }).catch(() => null);
    setBusy('');
    setConfirming('');
    if (!response?.ok) {
      const payload = await response?.json().catch(() => ({})) as { error?: string };
      return setError(payload?.error ?? '無効にできませんでした。');
    }
    const data = await response.json() as RecordDetail;
    setDetail(data);
    setDraft(Object.fromEntries(data.fields.map((field) => [field.name, field.value])));
  }

  const body = <div className="admin-record-sheet">
    <div className="admin-record-sheet-head">
      <h2>{detail?.label ?? '記録'}</h2>
      <button type="button" onClick={cleanupPending ? onSaved : onClose}>閉じる</button>
    </div>
    {error && <p className="admin-record-error" role="alert">{error}</p>}
    {!detail && !error && <p className="admin-record-note">読み込んでいます…</p>}
    {cleanupPending && <div role="status" className="admin-record-confirm">
      <p>記録は削除しました。一部の添付ファイルは消去待ちです。削除操作は繰り返さず、運用担当に確認してください。</p>
      <button type="button" onClick={onSaved}>一覧へ戻る</button>
    </div>}
    {detail && !cleanupPending && <>
      <p className="admin-record-note">{detail.note}</p>
      <p className="admin-record-note">{detail.abilities}</p>
      {!!detail.secretsNote && <p className="admin-record-note">{detail.secretsNote}</p>}
      <AdminRecordMedia key={`${kind}:${id}`} kind={kind} id={id} />
      {detail.historyEligible && <AdminRecordHistory key={`${kind}:${id}:history`} kind={kind} id={id} onChange={onHistoryChange} />}
      <div className="admin-record-form">
        {detail.fields.map((field) => {
          const choices = field.editable ? choicesFor(kind, field.name, field.value) : null;
          const value = draft[field.name] ?? '';
          return <label key={field.name}>{field.label}
            {!field.editable && field.input === 'bool' && <span className="admin-record-fixed">{boolText(field.name, field.value)}</span>}
            {!field.editable && field.input !== 'bool' && <span className="admin-record-fixed">{choicesFor(kind, field.name, field.value)?.find((choice) => choice.value === field.value)?.label ?? (field.value || '—')}</span>}
            {field.editable && field.input === 'bool' && <select value={value === '1' ? '1' : '0'} onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })}>
              <option value="1">{boolText(field.name, '1')}</option>
              <option value="0">{boolText(field.name, '0')}</option>
            </select>}
            {field.editable && field.input !== 'bool' && choices && <select value={value} onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })}>
              {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
            </select>}
            {field.editable && field.input === 'long' && !choices && <textarea value={value} onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })} />}
            {field.editable && field.input !== 'bool' && field.input !== 'long' && !choices && <input value={value} inputMode={field.input === 'number' ? 'numeric' : 'text'} onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })} />}
          </label>;
        })}
      </div>
      <div className="admin-record-actions">
        {detail.canEdit && <button type="button" className="is-primary" disabled={busy === 'save'} onClick={save}>{busy === 'save' ? '保存しています…' : '保存する'}</button>}
        {detail.canInvalidate && <button type="button" onClick={() => setConfirming('invalidate')}>無効化する</button>}
        {detail.canDelete && allowDelete && <button type="button" className="is-danger" onClick={() => setConfirming('delete')}>削除する</button>}
      </div>
      {confirming === 'delete' && <div className="admin-record-confirm" ref={(node) => node?.scrollIntoView({ block: 'nearest' })}>
        <p>{detail.deleteWarning}</p>
        <button type="button" className="is-danger" disabled={busy === 'delete'} onClick={destroy}>{busy === 'delete' ? '削除しています…' : '削除する'}</button>
        <button type="button" onClick={() => setConfirming('')}>やめる</button>
      </div>}
      {confirming === 'invalidate' && <div className="admin-record-confirm" ref={(node) => node?.scrollIntoView({ block: 'nearest' })}>
        <p>{detail.invalidateWarning}</p>
        <button type="button" className="is-danger" disabled={busy === 'invalidate'} onClick={invalidate}>{busy === 'invalidate' ? '無効にしています…' : '無効化する'}</button>
        <button type="button" onClick={() => setConfirming('')}>やめる</button>
      </div>}
    </>}
  </div>;

  if (embedded) return body;
  return <div className="admin-confirm-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
    <div className="admin-record-dialog" role="dialog" aria-modal="true" aria-label={detail?.label ?? '記録'}>{body}</div>
  </div>;
}

export default function RecordsDesk({ groupsKey = '' }: { groupsKey?: string }) {
  const [kinds, setKinds] = useState<KindInfo[] | null>(null);
  const [kind, setKind] = useState('');
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [total, setTotal] = useState(0);
  const [missing, setMissing] = useState(false);
  const [info, setInfo] = useState<KindInfo | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [offset, setOffset] = useState(0);
  const [showHidden, setShowHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    const groups = groupsKey ? groupsKey.split(',') : null;
    fetch('/api/admin/records').then((response) => response.ok ? response.json() : Promise.reject(new Error('読み込めませんでした')))
      .then((data) => {
        if (!alive) return;
        const list = (data as { kinds: KindInfo[] }).kinds.filter((item) => !groups || groups.includes(item.group));
        setKinds(list);
        setKind((current) => current && list.some((item) => item.key === current) ? current : list[0]?.key ?? '');
      })
      .catch(() => { if (alive) setError('記録の一覧を読み込めませんでした。'); });
    return () => { alive = false; };
  }, [groupsKey]);

  useEffect(() => {
    if (!kind) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      fetch(`/api/admin/records/${encodeURIComponent(kind)}?q=${encodeURIComponent(term)}&offset=${offset}`)
        .then((response) => response.ok ? response.json() : Promise.reject(new Error('読み込めませんでした')))
        .then((data) => {
          if (!alive) return;
          const payload = data as KindInfo & { rows: RecordRow[]; total: number; missing: boolean };
          setRows(payload.rows);
          setTotal(payload.total);
          setMissing(payload.missing);
          setInfo(payload);
          setError('');
        })
        .catch(() => { if (alive) setError('読み込めませんでした。'); });
    }, term ? 200 : 0);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [kind, term, offset, reloadKey]);

  const visibleRows = showHidden ? rows : rows.filter(row => !row.history?.hidden);
  const hiddenCount = rows.length - rows.filter(row => !row.history?.hidden).length;

  return <section className="admin-records">
    <label className="admin-record-pick">見たい記録
      <select value={kind} onChange={(event) => { setKind(event.target.value); setOpenId(''); setTerm(''); setOffset(0); setShowHidden(false); setRows([]); setInfo(null); }}>
        {(kinds ?? []).map((item) => <option key={item.key} value={item.key}>{item.group}：{item.label}</option>)}
      </select>
    </label>
    {info && <p className="admin-record-note">{info.note}{info.abilities}</p>}
    <form className="admin-search" onSubmit={(event) => event.preventDefault()}>
      <input value={term} onChange={(event) => { setTerm(event.target.value); setOffset(0); }} placeholder="名前・本文・メールで探す" />
    </form>
    {error && <p className="admin-record-error" role="alert">{error}</p>}
    {missing && <p className="admin-record-note">この記録の表は、まだこの環境にありません。</p>}
    {!missing && <p className="admin-record-count">{total.toLocaleString('ja-JP')}件{info?.supportsHistory ? '（原本）' : ''}</p>}
    {info?.supportsHistory && <label className="admin-record-note">
      <input type="checkbox" checked={showHidden} onChange={event => setShowHidden(event.target.checked)} />
      台帳で非表示の記録も表示（このページ：{hiddenCount}件）
    </label>}
    <ul className="admin-list">
      {!visibleRows.length && !missing && <li className="admin-empty">{hiddenCount ? 'このページの記録は非表示です。' : '該当する記録はありません。'}</li>}
      {visibleRows.map((row) => <li key={row.id}>
        <div className="admin-row-top"><b>{row.title}</b>
          {row.history?.hidden && <small>台帳で非表示</small>}
          {row.history?.corrected && <small>訂正あり</small>}
        </div>
        {!!row.body && <p className="admin-body">{row.body}</p>}
        {!!row.meta.length && <p className="admin-meta">{row.meta.map((item) => <span key={item}>{item}</span>)}</p>}
        <div className="admin-actions">
          <button type="button" onClick={() => setOpenId(row.id)}>中身を見る</button>
        </div>
      </li>)}
    </ul>
    {!missing && total > 50 && <nav className="admin-actions" aria-label="記録のページ">
      <button type="button" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 50))}>前のページ</button>
      <button type="button" disabled={offset + 50 >= total || offset >= 10000} onClick={() => setOffset(value => value + 50)}>次のページ</button>
    </nav>}
    {!!openId && <RecordEditor kind={kind} id={openId} onClose={() => setOpenId('')}
      onHistoryChange={() => setReloadKey(value => value + 1)}
      onSaved={() => { setOpenId(''); setReloadKey(value => value + 1); }} />}
  </section>;
}
