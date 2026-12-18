import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import {DEFAULT_MEETING_VENUE} from '@/app/meeting/venue-types';
import {getMeetingAdmin,hasMeetingVenue} from '@/app/meeting-admin-auth';
import {automationStatus,saveAutomation,syncSchedule,prepareScheduled} from '@/db/meeting-automation';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){const admin=await getMeetingAdmin();if(!admin)return Response.json({error:'権限がありません。'},{status:403,headers});const venueId=new URL(request.url).searchParams.get('venue')||admin.venues[0]?.id||'';if(!await hasMeetingVenue(admin,venueId))return Response.json({error:'権限がありません。'},{status:403,headers});if(venueId!==DEFAULT_MEETING_VENUE)return Response.json({error:'他会場はまちださがみ式の名簿TXTをアップロードしてください。'},{status:403,headers});return Response.json(await automationStatus(venueId),{headers});}
export async function POST(request: Request) {
  const admin = await getMeetingAdmin(true);
  if (!admin) return Response.json({ error: '権限がありません。' }, { status: 403, headers });
  if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: '送信元を確認してください。' }, { status: 403, headers });
  try {
    const text = await request.text();
    if (text.length > 4000) throw new Error('設定を確認してください。');
    const body = JSON.parse(text) as Record<string, unknown>;
    const venueId = typeof body.venueId === 'string' ? body.venueId : admin.venues[0]?.id || '';
    if (!await hasMeetingVenue(admin, venueId, true)) return Response.json({ error: '権限がありません。' }, { status: 403, headers });
    if (venueId !== DEFAULT_MEETING_VENUE) return Response.json({ error: '他会場はまちださがみ式の名簿TXTをアップロードしてください。' }, { status: 403, headers });
    const key = typeof body.key === 'string' ? body.key : '';
    const action = body.action;
    if (action !== 'save' && action !== 'sync' && !(action === 'prepare' && key)) throw new Error('操作を確認してください。');
    await withAdminRecordAudit({
      actorId: admin.user.userId, operation: action === 'save' ? 'schedule' : 'manual_run',
      kind: action === 'save' ? 'meeting-automation' : 'meeting-preparations', recordId: action === 'prepare' ? key : venueId,
    }, async () => {
      if (action === 'save') await saveAutomation(body, venueId);
      else if (action === 'sync') await syncSchedule(Date.now(), venueId);
      else await prepareScheduled(key, true, Date.now(), venueId);
    });
    return Response.json(await automationStatus(venueId), { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : '処理できませんでした。' },
      { status: error instanceof AdminAuditUnavailable ? 503 : 400, headers });
  }
}
