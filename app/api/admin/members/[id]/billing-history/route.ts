import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminBillingUnavailable, adminBillingCursorValid, readAdminBillingHistory } from '@/db/admin-billing-history';

function result(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!await getReadOnlyAdmin()) return result({ error: '権限がありません。' }, 404);
  const { id } = await context.params;
  const search = new URL(request.url).searchParams;
  const kind = search.get('kind');
  const cursor = search.get('after') ?? '';
  if ((kind !== null && kind !== 'invoices' && kind !== 'payments')
      || (cursor && (!kind || !adminBillingCursorValid(kind, cursor)))) {
    return result({ error: '表示する範囲を確認してください。' }, 400);
  }
  try {
    const history = await readAdminBillingHistory(id, kind, cursor);
    return history ? result(history) : result({ error: '会員が見つかりません。' }, 404);
  } catch (error) {
    if (error instanceof AdminBillingUnavailable && error.reason === 'key') {
      return result({ error: 'Stripeの閲覧専用接続が設定されていません。' }, 503);
    }
    if (error instanceof AdminBillingUnavailable && error.reason === 'unverified') {
      return result({ error: 'この会員とStripeの顧客情報の一致を確認できません。' }, 409);
    }
    // Stripeのエラーには顧客やアカウントの情報が含まれることがあるため返さない。
    return result({ error: 'Stripeの履歴を取得できませんでした。時間をおいて再度お試しください。' }, 502);
  }
}
