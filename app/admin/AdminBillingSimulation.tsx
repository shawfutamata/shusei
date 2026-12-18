'use client';

import { useEffect, useState } from 'react';
import type { SimCancelTiming, SimDashboard, SimPreview, SimReceipt } from '@/app/admin-billing-simulation-model';

const path = '/api/admin/billing-simulation';
const yen = (amount: number) => `${amount.toLocaleString('ja-JP')}円`;
const fmt = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'medium', timeStyle: 'short' });
const time = (value: string) => fmt.format(new Date(value));
const statuses = { active: '利用中', scheduled: '期間終了時に解約予定', canceled: '解約済み' };

async function readSimulation(signal?: AbortSignal): Promise<SimDashboard | null> {
  const answer = await fetch(path, { signal, cache: 'no-store' });
  if (!answer.ok) return null;
  return await answer.json() as SimDashboard;
}
type PostResult = { preview?: SimPreview; receipt?: SimReceipt; replayed?: boolean; error?: string };
async function submit(body: object): Promise<PostResult> {
  const answer = await fetch(path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  });
  const data = await answer.json() as PostResult;
  if (!answer.ok) throw new Error(data.error || '演習を実行できませんでした。');
  return data;
}

export default function AdminBillingSimulation() {
  const [model, setModel] = useState<SimDashboard | null>(null);
  const [amount, setAmount] = useState('');
  const [timing, setTiming] = useState<SimCancelTiming>('period_end');
  const [proposal, setProposal] = useState<SimPreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void readSimulation(controller.signal).then(value => { if (!controller.signal.aborted) setModel(value); }).catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!model) return null;
  const { charge, subscription } = model.fixture;
  const remaining = charge.chargedYen - charge.refundedYen;

  async function prepare(body: object) {
    if (busy || proposal) return;
    setBusy(true);
    setError('');
    setResult('');
    setConfirmed(false);
    try {
      const next = await submit({ step: 'preview', ...body });
      if (!next.preview) throw new Error('確認内容を読み込めませんでした。');
      setProposal(next.preview);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '確認内容を読み込めませんでした。');
    } finally {
      setBusy(false);
    }
  }

  async function execute() {
    if (!proposal || !confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await submit({ step: 'confirm', confirmationId: proposal.confirmationId, confirm: true });
      if (!next.receipt) throw new Error('模擬実行結果を確認できませんでした。');
      setProposal(null);
      setConfirmed(false);
      setAmount('');
      setResult(next.replayed ? 'すでに模擬実行済みです。二重には記録していません。' : '模擬実行が完了しました。実際の決済・契約に変更はありません。');
      const current = await readSimulation();
      if (current) setModel(current);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '模擬実行結果を確認できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  return <details className="mdetail-block" aria-label="解約・返金の演習">
    <summary><strong>解約・返金の演習（開発専用）</strong></summary>
    <p className="mdetail-note">この演習は、開いている実会員の情報とは無関係です。下の架空の決済・契約だけが対象で、Stripeには接続しません。</p>
    <form onSubmit={event => { event.preventDefault(); void prepare({ action: 'refund', target: charge.id, amountYen: Number(amount) }); }}>
      <p><b>架空の決済：</b><code>{charge.id}</code> ／ 決済額 {yen(charge.chargedYen)} ／ 返金可能 {yen(remaining)}</p>
      <div className="mdetail-act">
        <label>返金額（円） <input type="number" inputMode="numeric" min={1} max={remaining} step={1} required value={amount}
          disabled={busy || Boolean(proposal) || remaining === 0} onChange={event => setAmount(event.target.value)} /></label>
        <button type="submit" disabled={busy || Boolean(proposal) || remaining === 0}>返金の内容を確認</button>
      </div>
    </form>
    <form onSubmit={event => { event.preventDefault(); void prepare({ action: 'cancel', target: subscription.id, timing }); }}>
      <p><b>架空の契約：</b><code>{subscription.id}</code> ／ 月額 {yen(subscription.monthlyYen)} ／ {statuses[subscription.status]}</p>
      <div className="mdetail-act">
        <label>解約する時期 <select value={timing} onChange={event => setTiming(event.target.value === 'now' ? 'now' : 'period_end')}
          disabled={busy || Boolean(proposal) || subscription.status !== 'active'}>
          <option value="period_end">期間終了時</option><option value="now">すぐに</option>
        </select></label>
        <button type="submit" disabled={busy || Boolean(proposal) || subscription.status !== 'active'}>解約の内容を確認</button>
      </div>
    </form>
    {proposal && <section className="mdetail-block" aria-label="模擬実行の最終確認">
      <h3>模擬実行の最終確認</h3>
      <p>{proposal.action === 'refund' ? '返金' : '解約'}の対象：<code>{proposal.target}</code></p>
      <p>変更金額：{yen(proposal.amountYen)} ／ 適用予定：{time(proposal.effectiveAt)}</p>
      <p>変更前：{proposal.before}<br />変更後：{proposal.after}</p>
      <ul>{proposal.impacts.map(impact => <li key={impact}>{impact}</li>)}</ul>
      <p className="mdetail-note">この確認の有効期限：{time(proposal.expiresAt)}（日本時間）</p>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} /> 架空の操作であることを確認しました</label>
      <div className="mdetail-act">
        <button type="button" disabled={busy} onClick={() => { setProposal(null); setConfirmed(false); setError(''); }}>やめる</button>
        <button type="button" disabled={!confirmed || busy} onClick={() => void execute()}>模擬実行する</button>
      </div>
    </section>}
    {error && <p role="alert">{error}</p>}
    {result && <p role="status">{result}</p>}
    <h4>自分の演習の操作履歴</h4>
    <p className="mdetail-note">直近50件。ローカル開発サーバーを再起動すると消えます。実際の操作履歴には入りません。</p>
    {model.audit.length ? <ul className="mdetail-list">
      {model.audit.map(row => <li key={row.simulationId}>
        <div className="mdetail-row-top"><b>模擬{row.action === 'refund' ? '返金' : '解約'}</b><span>{time(row.when)}</span></div>
        <p className="admin-meta"><span>{row.target}</span><span>{yen(row.amountYen)}</span><span>{row.before} → {row.after}</span></p>
        <p className="mdetail-note">適用予定：{time(row.effectiveAt)}</p>
      </li>)}
    </ul> : <p className="mdetail-note">まだ模擬実行はありません。</p>}
  </details>;
}
