import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { readRecord, RecordError } from '@/db/admin-records';
import { appendHistoryAnnotation, HistoryError, readHistoryAnnotations } from '@/db/admin-history-annotations';
import { adminHistoryRef, supportsAdminHistory } from '@/db/admin-history-refs';

type Context = { params: Promise<{ kind: string; id: string }> };
const headers = { 'Cache-Control': 'private, no-store' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

async function target(context: Context) {
  const { kind, id } = await context.params;
  if (!supportsAdminHistory(kind)) throw new HistoryError('この記録は訂正履歴の対象ではありません。', 404);
  // The existing admin reader only returns allowlisted non-secret fields.
  const record = await readRecord(kind, decodeURIComponent(id));
  const source = Object.fromEntries(record.fields.map(({ name, value }) => [name, value]));
  const ref = await adminHistoryRef(kind, source);
  if (!ref) throw new HistoryError('処理中または対象外の記録には追加できません。', 409);
  return { kind, ref };
}

function failed(error: unknown) {
  if (error instanceof HistoryError) return json({ error: error.message }, error.status);
  if (error instanceof RecordError) return json({ error: '記録が見つかりませんでした。' }, 404);
  return json({ error: '訂正履歴の処理を確認できませんでした。履歴を確認してください。' }, 503);
}

export async function GET(request: Request, context: Context) {
  if (!await getReadOnlyAdmin()) return json({ error: '権限がありません。' }, 404);
  try {
    const url = new URL(request.url);
    const cursor = url.searchParams.get('before');
    const before = cursor == null ? null : Number(cursor);
    if (before !== null && (!Number.isSafeInteger(before) || before < 1)) return json({ error: '表示位置を確認してください。' }, 400);
    const { kind, ref } = await target(context);
    return json(await readHistoryAnnotations(kind, ref, before));
  } catch (error) { return failed(error); }
}

export async function POST(request: Request, context: Context) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return json({ error: '権限がありません。' }, 404);
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: '送信元を確認してください。' }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ error: '入力を確認してください。' }, 415);
  if (Number(request.headers.get('content-length')) > 15000) return json({ error: '入力が長すぎます。' }, 413);
  try {
    const text = await request.text();
    if (text.length > 10000) return json({ error: '入力が長すぎます。' }, 413);
    let input: unknown;
    try { input = JSON.parse(text); } catch { return json({ error: '入力を確認してください。' }, 400); }
    const { kind, ref } = await target(context);
    await appendHistoryAnnotation(kind, ref, admin.userId, input);
    return json({ saved: true }, 201);
  } catch (error) { return failed(error); }
}
