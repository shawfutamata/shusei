'use client';

import { useEffect, useState } from 'react';
import { detailImage, listThumbnail } from '@/app/resize-image';
import styles from './admin-record-media.module.css';

type Slot = { id: string; title: string; type: 'image' | 'video'; expired: boolean; revision: string };
const supported = ['members', 'requests', 'ad-slots', 'business-cards', 'introduction-messages', 'ad-introduction-messages', 'direct-messages'];

export default function AdminRecordMedia({ kind, id }: { kind: string; id: string }) {
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [action, setAction] = useState<'replace' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const base = `/api/admin/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/media`;
  const canUse = supported.includes(kind);
  useEffect(() => {
    if (!open || !canUse) return;
    const abort = new AbortController();
    fetch(base, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('load');
        const data = await res.json() as { slots: Slot[] };
        if (!abort.signal.aborted) setSlots(data.slots);
      })
      .catch(() => { if (!abort.signal.aborted) setError('添付の一覧を読み込めませんでした。'); });
    return () => abort.abort();
  }, [base, canUse, open, refresh]);

  if (!canUse) return null;

  function choose(slot: Slot, next: 'replace' | 'delete') {
    setFile(null);
    setError('');
    setStatus('');
    setSelected(slot);
    setAction(next);
  }
  function cancel() { setFile(null); setSelected(null); setAction(null); }
  async function apply() {
    if (busy || !selected || !action || (action === 'replace' && !file)) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const replacing = action === 'replace' && file;
      let res: Response;
      if (replacing) {
        const data = new FormData();
        data.set('slot', selected.id);
        data.set('revision', selected.revision);
        if (selected.id.startsWith('photo-')) {
          const [thumb, full] = await Promise.all([listThumbnail(file), detailImage(file)]);
          data.set('thumbnail', thumb);
          data.set('file', full);
        } else {
          data.set('file', selected.type === 'image' ? await detailImage(file) : file);
        }
        res = await fetch(base, { method: 'PUT', body: data });
      } else {
        res = await fetch(base, {
          method: 'DELETE', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ slot: selected.id, revision: selected.revision, confirm: true }),
        });
      }
      const result = await res.json().catch(() => null) as { error?: string; cleanupPending?: number } | null;
      if (!res.ok) {
        if (res.status === 409) { cancel(); setRefresh((n) => n + 1); }
        throw new Error(result?.error ?? '添付の変更に失敗しました。');
      }
      setStatus(result?.cleanupPending
        ? '画面からは外れましたが、古いファイルの一部を削除できませんでした。運用担当に確認してください。'
        : replacing ? '添付を差し替えました。' : '添付だけを削除しました。');
      cancel();
      setRefresh((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '添付の変更に失敗しました。');
    } finally { setBusy(false); }
  }

  return <section className={styles.section} aria-label="写真・動画・添付画像">
    <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? '写真・動画・添付画像を閉じる' : '写真・動画・添付画像を確認する'}
    </button>
    {open && <div className={styles.content}>
      <p className={styles.help}>添付だけを差し替え・削除できます。投稿やメッセージの本文は変わりません。</p>
      {!!error && <p className={styles.error} role="alert">{error}</p>}
      {!!status && <p className={styles.help} role="status">{status}</p>}
      {slots === null && !error && <p className={styles.help} role="status">添付を読み込んでいます…</p>}
      {slots?.length === 0 && <p className={styles.help}>添付は登録されていません。</p>}
      {slots?.map((slot) => {
        const url = `${base}?slot=${encodeURIComponent(slot.id)}&v=${slot.revision}`;
        return <article key={slot.revision} className={styles.card}>
          <h3>{slot.title}</h3>
          {slot.expired ? <p className={styles.help}>保存期限が過ぎています。画像は表示・差し替えできません。</p>
            : slot.type === 'video'
              // メディア自体の captions は素材が持つ場合のみ。操作UIは読み上げ対応。
              ? <video className={styles.preview} controls playsInline preload="metadata" src={url} aria-label={slot.title} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img className={styles.preview} src={url} alt={slot.title} loading="lazy" />}
          {selected?.id !== slot.id && <div className={styles.actions}>
            {!slot.expired && <button type="button" disabled={busy} onClick={() => choose(slot, 'replace')}>この{slot.type === 'video' ? '動画' : '画像'}を差し替える</button>}
            <button type="button" disabled={busy} className={styles.danger} onClick={() => choose(slot, 'delete')}>この添付だけを削除</button>
          </div>}
          {selected?.id === slot.id && <div className={styles.confirm}>
            {action === 'replace'
              ? <label>差し替えるファイル
                <input type="file" disabled={busy} accept={slot.type === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp'} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              : <p>「{slot.title}」だけを削除します。削除したファイルは元に戻せません。</p>}
            <div className={styles.actions}>
              <button type="button" className={action === 'delete' ? styles.danger : undefined} disabled={busy || (action === 'replace' && !file)} onClick={apply}>
                {busy ? '処理しています…' : action === 'replace' ? '差し替えを確定' : '削除を確定'}
              </button>
              <button type="button" disabled={busy} onClick={cancel}>やめる</button>
            </div>
          </div>}
        </article>;
      })}
    </div>}
  </section>;
}
