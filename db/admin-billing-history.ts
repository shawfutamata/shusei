import { env } from 'cloudflare:workers';
import Stripe from 'stripe';

export type BillingHistoryKind = 'invoices' | 'payments';
export type AdminBillingRow = {
  id: string;
  number: string;
  created: number;
  currency: string;
  total: number;
  paid: number;
  refunded: number;
  status: string;
};
export type AdminBillingPage = { rows: AdminBillingRow[]; next: string | null };
export type AdminBillingHistory = { invoices: AdminBillingPage | null; payments: AdminBillingPage | null; linked: boolean; mode: 'test' | 'live' | null };

export class AdminBillingUnavailable extends Error {
  constructor(readonly reason: 'key' | 'unverified') { super(reason); }
}

const empty = (): AdminBillingPage => ({ rows: [], next: null });
const customerPattern = /^cus_[A-Za-z0-9]{1,120}$/;
export function adminBillingCursorValid(kind: BillingHistoryKind, cursor: string) {
  return (kind === 'invoices' ? /^in_[A-Za-z0-9_]{1,120}$/ : /^(ch|py)_[A-Za-z0-9_]{1,120}$/).test(cursor);
}

/** 閲覧専用。既存の支払い用キーにはフォールバックせず、初期化も行わない。 */
export async function readAdminBillingHistory(memberId: string, kind: BillingHistoryKind | null, cursor: string): Promise<AdminBillingHistory | null> {
  const row = await env.DB.prepare('SELECT stripe_customer_id AS customer FROM members WHERE id = ?')
    .bind(memberId).first<{ customer: string }>();
  if (!row) return null;
  if (!row.customer) return { linked: false, mode: null, invoices: empty(), payments: empty() };
  if (!customerPattern.test(row.customer)) throw new AdminBillingUnavailable('unverified');

  const key = env.STRIPE_ADMIN_READ_KEY?.trim();
  if (!key || !/^rk_(test|live)_/.test(key)) throw new AdminBillingUnavailable('key');
  const stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 0, timeout: 6_000 });
  // D1の顧客番号は修正できるが、それだけで別会員の財務情報を表示しない。
  const customer = await stripe.customers.retrieve(row.customer);
  if (customer.deleted || customer.id !== row.customer || customer.metadata.memberId !== memberId) {
    throw new AdminBillingUnavailable('unverified');
  }
  const options = { customer: row.customer, limit: 20, ...(cursor ? { starting_after: cursor } : {}) };
  const [invoices, payments] = await Promise.all([
    kind !== 'payments' ? stripe.invoices.list(options).then(({ data, has_more }) => page('invoices', data.map(item => ({
      id: item.id, number: item.number ?? '', created: item.created, currency: item.currency, total: item.total, paid: item.amount_paid,
      refunded: 0, status: item.status ?? 'unknown',
    })), has_more)) : null,
    kind !== 'invoices' ? stripe.charges.list(options).then(({ data, has_more }) => page('payments', data.map(item => ({
      id: item.id, number: '', created: item.created, currency: item.currency, total: item.amount, paid: item.amount_captured,
      refunded: item.amount_refunded, status: item.refunded ? 'refunded' : item.amount_refunded > 0 ? 'partially_refunded'
        : item.status === 'succeeded' && !item.captured ? 'authorized' : item.status,
    })), has_more)) : null,
  ]);
  // URL、氏名、住所、メール、カード、metadata等の生データはクライアントに渡さない。
  return { linked: true, mode: key.startsWith('rk_test_') ? 'test' : 'live', invoices, payments };
}

function page(kind: BillingHistoryKind, rows: AdminBillingRow[], hasMore: boolean): AdminBillingPage {
  const last = rows.at(-1)?.id;
  return { rows, next: hasMore && last && adminBillingCursorValid(kind, last) ? last : null };
}
