import { runAdminManualTask } from '@/app/admin-manual-run';
import { env } from 'cloudflare:workers';
import { flushLineNotifications } from '@/db/line-notifications';
export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const expected = env.LINE_NOTIFY_CRON_TOKEN || '';
  let difference = supplied.length ^ expected.length;
  for (let i = 0; i < Math.max(supplied.length, expected.length); i++) difference |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  const automation = expected.length >= 32 && difference === 0;
  if (automation) return Response.json(await flushLineNotifications(), { headers: { 'Cache-Control': 'no-store' } });
  return runAdminManualTask(request, 'line-notifications', flushLineNotifications, { requireOrigin: true });
}
