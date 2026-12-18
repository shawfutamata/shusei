import { env } from 'cloudflare:workers';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { listAdminMediaRetryStatus } from '@/db/admin-media-retry';

const headers = { 'cache-control': 'private, no-store' };
export async function GET() {
  if (!await getReadOnlyAdmin()) return Response.json({ error: '権限がありません。' }, { status: 404, headers });
  try {
    return Response.json(await listAdminMediaRetryStatus(env.DB), { headers });
  } catch {
    return Response.json({ error: '添付削除の状態を読み込めませんでした。' }, { status: 503, headers });
  }
}
