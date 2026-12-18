'use client';

import { useState } from 'react';
import type { AdminBillingHistory, AdminBillingPage, BillingHistoryKind } from '@/db/admin-billing-history';

const labels: Record<string, string> = {
  draft: '下書き', open: '未払い', paid: '支払済み', uncollectible: '回収不能', void: '無効',
  pending: '処理中', succeeded: '成功', failed: '失敗', refunded: '全額返金済み',
  partially_refunded: '一部返金済み', authorized: '未確定（承認済み）',
};
const zeroDecimals = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
const threeDecimals = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);
const date = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'medium' });

// 金額はStripeの最小通貨単位。ISKとUGXもStripe APIでは100分の1単位を使う。
function amount(minor: number, currency: string) {
  if (!/^[a-z]{3}$/.test(currency)) return '—';
  const digits = zeroDecimals.has(currency) ? 0 : threeDecimals.has(currency) ? 3 : 2;
  return new Intl.NumberFormat('ja-JP', {
    style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'code',
    minimumFractionDigits: ['isk', 'ugx'].includes(currency) ? 0 : digits, maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}

function mergePage(old: AdminBillingPage | null, added: AdminBillingPage | null): AdminBillingPage | null {
  if (!added) return old;
  const previous = old?.rows ?? [];
  const seen = new Set(previous.map(row => row.id));
  return { rows: [...previous, ...added.rows.filter(row => !seen.has(row.id))], next: added.next };
}

export default function AdminBillingHistoryPanel({ memberId }: { memberId: string }) {
  const [data, setData] = useState<AdminBillingHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(kind?: BillingHistoryKind, cursor?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    const query = new URLSearchParams();
    if (kind && cursor) { query.set('kind', kind); query.set('after', cursor); }
    try {
      const response = await fetch(`/api/admin/members/${encodeURIComponent(memberId)}/billing-history?${query}`, { cache: 'no-store' });
      const body = await response.json() as AdminBillingHistory & { error?: string };
      if (!response.ok) throw new Error(body?.error || 'Stripeの履歴を読み込めません。');
      const incoming = body;
      setData(old => kind && old && incoming.linked
        ? { linked: true, mode: incoming.mode, invoices: mergePage(old.invoices, incoming.invoices), payments: mergePage(old.payments, incoming.payments) }
        : incoming);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Stripeの履歴を読み込めません。');
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Stripe請求・決済履歴">
    <h4>Stripe請求・決済履歴</h4>
    <p className="mdetail-note">閲覧専用です。請求書と決済には同じ支払いが載る場合があるため、合算しないでください。</p>
    <div className="mdetail-act">
      <button type="button" onClick={() => void load()} disabled={busy}>{data ? 'Stripeの履歴を再読み込み' : 'Stripeの履歴を読み込む'}</button>
    </div>
    {busy && <p className="mdetail-note" role="status">Stripeの履歴を読み込み中…</p>}
    {error && <p className="mdetail-note" role="alert">{error}</p>}
    {data && !data.linked && <p className="mdetail-note">この会員にStripeの顧客情報は登録されていません。</p>}
    {data?.mode === 'test' && <p className="mdetail-note"><strong>Stripeテスト環境の記録です。</strong></p>}
    {data?.linked && (['invoices', 'payments'] as const).map(kind => {
      const section = data[kind];
      const isInvoice = kind === 'invoices';
      const name = isInvoice ? '請求書' : '決済';
      return <div key={kind}>
        <h4>{name}</h4>
        {section?.rows.length ? <ul className="mdetail-list">
          {section.rows.map(row => <li key={row.id}>
            <div className="mdetail-row-top"><b>{labels[row.status] ?? '不明'}</b><span>{date.format(row.created * 1_000)}</span></div>
            <p className="admin-meta">
              {row.number && <span>請求書番号：{row.number}</span>}
              <span>{isInvoice ? '請求合計' : '決済額'}：{amount(row.total, row.currency)}</span>
              <span>{isInvoice ? '支払済み' : '確定額'}：{amount(row.paid, row.currency)}</span>
              {!isInvoice && row.refunded > 0 && <span>返金済み：{amount(row.refunded, row.currency)}</span>}
            </p>
          </li>)}
        </ul> : <p className="mdetail-note">{name}の履歴はありません。</p>}
        {section?.next && <div className="mdetail-act"><button type="button" disabled={busy}
          onClick={() => void load(kind, section.next ?? undefined)}>{name}をさらに表示</button></div>}
      </div>;
    })}
  </section>;
}
