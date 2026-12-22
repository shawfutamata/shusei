'use client';

import { FormEvent, useEffect, useState } from 'react';
import { requestReportReasons } from '@/app/request-policy';

export function MemberSafetyActions({ memberId, memberName, onBlocked }: {
  memberId: string; memberName: string; onBlocked: () => void;
}) {
  const [open, setOpen] = useState<'report' | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  async function block() {
    if (busy) return;
    if (!window.confirm(`${memberName}さんをブロックしますか？\nこの方の案件とメッセージは表示されなくなり、相手からも連絡できなくなります。`)) return;
    setBusy(true);
    try {
      const response = await fetch('/api/blocks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberId }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'ブロックできませんでした。');
      onBlocked();
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'ブロックできませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="member-safety">
      <button type="button" className="detail-report-button" onClick={() => setOpen('report')}>この会員に異議申し立て</button>
      <button type="button" className="detail-report-button" onClick={() => void block()} disabled={busy}>この会員をブロック</button>
      {note && <p className="member-empty">{note}</p>}
      {open === 'report' && <ReportForm targetKind="member" targetId={memberId} title={`${memberName}さん`} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function MessageReportButton({ messageId }: { messageId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="detail-report-button" onClick={() => setOpen(true)}>このメッセージに異議申し立て</button>
      {open && <ReportForm targetKind="message" targetId={messageId} title="このメッセージ" onClose={() => setOpen(false)} />}
    </>
  );
}

export function BlockedMembersPanel() {
  const [members, setMembers] = useState<{ id: string; displayName: string; company: string }[] | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    let alive = true;
    void fetch('/api/blocks').then(async (response) => {
      const data = await response.json() as { members?: { id: string; displayName: string; company: string }[]; error?: string };
      if (!alive) return;
      if (!response.ok) throw new Error(data.error || '一覧を読めませんでした。');
      setMembers(data.members ?? []);
    }).catch((error) => { if (alive) setNote(error instanceof Error ? error.message : '一覧を読めませんでした。'); });
    return () => { alive = false; };
  }, []);
  async function unblock(memberId: string) {
    const response = await fetch('/api/blocks', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberId }) });
    const data = await response.json() as { members?: { id: string; displayName: string; company: string }[]; error?: string };
    if (!response.ok) return setNote(data.error || '解除できませんでした。');
    setMembers(data.members ?? []);
  }
  return (
    <section aria-labelledby="blocks-title">
      <header className="profile-page-heading"><p>BLOCK</p><h1 id="blocks-title">ブロックした会員</h1><span>ブロックした方の案件とメッセージは表示されません。解除すると、また表示されます。</span></header>
      {note && <p>{note}</p>}
      {members === null ? <p>読み込んでいます…</p> : !members.length ? <p>ブロックしている会員はいません。</p> : <ul className="admin-list">{members.map((member) => (
        <li key={member.id}><b>{member.displayName}</b><small>{member.company || '会社名なし'}</small>
          <button type="button" onClick={() => void unblock(member.id)}>ブロックを解除する</button></li>
      ))}</ul>}
    </section>
  );
}

export function AccountDeletionPanel() {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function requestDeletion() {
    if (!window.confirm('アカウント削除を依頼しますか？\nすぐに消せる場合は削除します。ほかの会員とのやり取りや請求の記録がある場合は、依頼を受け付けて運営が確認します。')) return;
    setBusy(true);
    try {
      const response = await fetch('/api/account/deletion', { method: 'POST' });
      const data = await response.json() as { error?: string; message?: string; done?: boolean };
      if (!response.ok) throw new Error(data.error || '依頼できませんでした。');
      setNote(data.message || '削除の依頼を受け付けました。');
      if (data.done) window.location.assign('/login/member?login=account_removed');
    } catch (error) {
      setNote(error instanceof Error ? error.message : '依頼できませんでした。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="delete-title">
      <header className="profile-page-heading"><p>DELETE</p><h1 id="delete-title">アカウントの削除</h1><span>削除は元に戻せません。すぐに消せる記録だけを消し、請求や共有の記録がある場合は依頼として残します。</span></header>
      <button type="button" className="submit-button" disabled={busy} onClick={() => void requestDeletion()}>アカウント削除を依頼する</button>
      {note && <p role="status">{note}</p>}
    </section>
  );
}

export function TermsAgreePanel({ onAgreed }: { onAgreed: () => void }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!agree || busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/terms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agree: true }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || '同意を保存できませんでした。');
      onAgreed();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '同意を保存できませんでした。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)}>
      <ul>
        <li>法令や公序良俗に反する投稿はできません。</li>
        <li>宗教・ネットワークビジネスへの勧誘、外部コミュニティへの誘導は禁止です。</li>
        <li>ほかの会員を威圧したり、不快にさせたりする行為は禁止です。</li>
        <li>他人になりすますこと、本人の同意なく個人情報を載せることは禁止です。</li>
      </ul>
      <p><a href="/terms" target="_blank" rel="noreferrer">利用規約を読む</a></p>
      <label><input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} /> 利用規約と禁止事項に同意します</label>
      {error && <p role="alert">{error}</p>}
      <button className="submit-button" disabled={!agree || busy}>{busy ? '保存しています…' : '同意して投稿へ進む'}</button>
    </form>
  );
}

function ReportForm({ targetKind, targetId, title, onClose }: {
  targetKind: 'member' | 'message'; targetId: string; title: string; onClose: () => void;
}) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch('/api/reports', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ targetKind, targetId, reason: form.get('reason'), details: form.get('details') }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || '送れませんでした。');
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '送れませんでした。');
    } finally {
      setBusy(false);
    }
  }
  if (sent) return <div className="report-success"><b>運営へ送信しました</b><p>内容を確認し、必要に応じて対応します。</p><button type="button" onClick={onClose}>閉じる</button></div>;
  return (
    <form className="report-form" onSubmit={(event) => void submit(event)}>
      <p>対象：{title}</p>
      <label>理由<select name="reason" required defaultValue=""><option value="" disabled>選んでください</option>{requestReportReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}</select></label>
      <label>詳しい内容<textarea name="details" maxLength={1000} rows={4} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="submit-button" disabled={busy}>{busy ? '送っています…' : '運営へ送る'}</button>
      <button type="button" onClick={onClose}>やめる</button>
    </form>
  );
}
