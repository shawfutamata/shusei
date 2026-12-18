import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';
import {getMeetingAdmin,hasMeetingVenue} from '@/app/meeting-admin-auth';
import {saveMeetingVenue,setMeetingOperator,meetingOperators} from '@/db/meeting-venues';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){const admin=await getMeetingAdmin();if(!admin)return Response.json({error:'権限がありません。'},{status:403,headers});const id=new URL(request.url).searchParams.get('id');if(id&&!await hasMeetingVenue(admin,id))return Response.json({error:'権限がありません。'},{status:403,headers});return Response.json({venues:admin.venues,platform:admin.platform,operators:admin.platform&&id?await meetingOperators(id):[]},{headers});}
export async function POST(request: Request) {
  const admin = await getMeetingAdmin(true);
  if (!admin?.platform) return Response.json({ error: '権限がありません。' }, { status: 403, headers });
  if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: '送信元を確認してください。' }, { status: 403, headers });
  try {
    const raw = await request.text();
    if (raw.length > 5000) throw new Error('設定を確認してください。');
    const body = JSON.parse(raw) as Record<string, unknown>;
    const venueId = typeof body.id === 'string' ? body.id : '';
    if (body.action === 'save') {
      const id = await withAdminRecordAudit({ actorId: admin.user.userId,
        operation: venueId ? 'update' : 'create', kind: 'meeting-venues', recordId: venueId || 'new' },
      () => saveMeetingVenue(body));
      return Response.json({ id }, { headers });
    }
    if (body.action === 'operator' && venueId) {
      await withAdminRecordAudit({ actorId: admin.user.userId, operation: body.enabled === false ? 'delete' : 'update',
        kind: 'meeting-operators', recordId: venueId }, () => setMeetingOperator(venueId, body.email, body.enabled));
      return Response.json({ saved: true }, { headers });
    }
    throw new Error('操作を確認してください。');
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : '保存できませんでした。' },
      { status: error instanceof AdminAuditUnavailable ? 503 : 400, headers });
  }
}
