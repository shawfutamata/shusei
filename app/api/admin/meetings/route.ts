import { AdminAuditUnavailable, withAdminRecordAudit, type AdminAuditOperation } from '@/db/admin-record-audit';
import { NextResponse } from 'next/server';
import {getMeetingAdmin,hasMeetingVenue} from '@/app/meeting-admin-auth';
import {DEFAULT_MEETING_VENUE} from '@/app/meeting/venue-types';
import { adminMeetingSummaries,listMeetings,meeting,attendees,createMeeting,meetingAnalysisProgress,removeCandidate,publishMeeting,roster,importRoster,setMeetingDeadline } from '@/db/meetings';
import {preanalysisProgress} from '@/db/meeting-preanalysis';
import {startMeetingAnalysis,restartMeetingAnalysis} from '@/db/meeting-analysis';
import { setQrTableCount,qrTableCount } from '@/db/meeting-automation';
import {updateMeeting,deleteMeeting,meetingTrash,trashedMeeting,restoreMeeting,emptyMeetingTrash} from '@/db/meeting-management';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request) {
  const admin=await getMeetingAdmin();if(!admin) return NextResponse.json({error:'権限がありません。'},{status:403,headers});
  const url=new URL(request.url),id=url.searchParams.get('id');
  if(url.searchParams.get('trash')==='1'){const venueId=url.searchParams.get('venue')||admin.venues[0]?.id||DEFAULT_MEETING_VENUE;if(!await hasMeetingVenue(admin,venueId))return NextResponse.json({error:'権限がありません。'},{status:403,headers});return NextResponse.json({trash:await meetingTrash(venueId)},{headers});}
  const venueId=new URL(request.url).searchParams.get('venue')||admin.venues[0]?.id||DEFAULT_MEETING_VENUE;
  const event=id?await meeting(id):null;
  if(!await hasMeetingVenue(admin,event?.venueId||venueId))return NextResponse.json({error:'権限がありません。'},{status:403,headers});
  if(id&&!event)return NextResponse.json({error:'例会が見つかりません。'},{status:404,headers});
  if(id&&url.searchParams.get('progress')==='1')return NextResponse.json({progress:await meetingAnalysisProgress(id),preanalysis:await preanalysisProgress(id)},{headers});
  return NextResponse.json(id?{event,attendees:await attendees(id),roster:await roster(id),qrTables:await qrTableCount(id),preanalysis:await preanalysisProgress(id)}:{events:await listMeetings(venueId),summaries:await adminMeetingSummaries(venueId)},{headers});
}
const meetingActions = {
  update: ['update', 'meeting-events'], delete: ['delete', 'meeting-events'],
  deadline: ['update', 'meeting-events'], 'qr-tables': ['update', 'meeting-qr'], import: ['import', 'meeting-roster'],
  analyze: ['manual_run', 'meeting-analysis-jobs'], reanalyze: ['manual_run', 'meeting-analysis-jobs'],
  remove: ['delete', 'meeting-answers'], publish: ['publish', 'meeting-events'],
} satisfies Record<string, [AdminAuditOperation, string]>;

export async function POST(request: Request) {
  const admin = await getMeetingAdmin(true);
  if (!admin) return NextResponse.json({ error: '権限がありません。' }, { status: 403, headers });
  if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return NextResponse.json({ error: '送信元を確認してください。' }, { status: 403, headers });
  }
  const audit = <T>(operation: AdminAuditOperation, kind: string, recordId: string, action: () => Promise<T>) =>
    withAdminRecordAudit({ actorId: admin.user.userId, operation, kind, recordId }, action);
  const forbidden = () => NextResponse.json({ error: '権限がありません。' }, { status: 403, headers });
  try {
    const text = await request.text();
    if (text.length > 500000) throw new Error('名簿のデータが大きすぎます。');
    const body = JSON.parse(text) as Record<string, unknown>;
    const venueId = typeof body.venueId === 'string' ? body.venueId : admin.venues[0]?.id || DEFAULT_MEETING_VENUE;
    if (body.action === 'create') {
      if (!await hasMeetingVenue(admin, venueId, true)) return forbidden();
      const id = await audit('create', 'meeting-events', venueId, () => createMeeting(body, venueId));
      return NextResponse.json({ id }, { headers });
    }
    if (body.action === 'empty-trash') {
      if (!await hasMeetingVenue(admin, venueId, true)) return forbidden();
      const purged = await audit('delete', 'meeting-trash', venueId, () => emptyMeetingTrash(venueId, body.confirmation));
      return NextResponse.json({ purged }, { headers });
    }
    if (body.action === 'restore') {
      const trashed = typeof body.id === 'string' ? await trashedMeeting(body.id, true) : null;
      if (!trashed) throw new Error('ゴミ箱のイベントを選んでください。');
      if (!await hasMeetingVenue(admin, trashed.venueId, true)) return forbidden();
      await audit('restore', 'meeting-trash', trashed.id, () => restoreMeeting(trashed.id));
      return NextResponse.json({ restored: true }, { headers });
    }
    const id = body.id;
    if (typeof id !== 'string') throw new Error('例会を選んでください。');
    const event = await meeting(id, true);
    if (!event) throw new Error('例会を選んでください。');
    if (!await hasMeetingVenue(admin, event.venueId || DEFAULT_MEETING_VENUE, true)) return forbidden();
    const action = body.action;
    if (typeof action !== 'string' || !Object.hasOwn(meetingActions, action)) throw new Error('操作を確認してください。');
    const [operation, kind] = meetingActions[action as keyof typeof meetingActions];
    await audit(operation, kind, id, async () => {
      switch (action) {
        case 'update': return updateMeeting(id, body);
        case 'delete': return deleteMeeting(id, body.confirmation);
        case 'deadline': return setMeetingDeadline(id, body.closesAt);
        case 'qr-tables': return setQrTableCount(id, body.tables);
        case 'import': return importRoster(id, body.people, body.consent);
        case 'analyze': return startMeetingAnalysis(id);
        case 'reanalyze': return restartMeetingAnalysis(id);
        case 'remove':
          if (typeof body.personId !== 'string' || typeof body.candidateId !== 'string') throw new Error('候補を確認してください。');
          return removeCandidate(id, body.personId, body.candidateId);
        case 'publish': return publishMeeting(id);
      }
    });
    if (action === 'delete') return NextResponse.json({ deleted: true }, { headers });
    return NextResponse.json({ event: await meeting(id), attendees: await attendees(id), roster: await roster(id),
      qrTables: await qrTableCount(id), preanalysis: await preanalysisProgress(id) }, { headers });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '処理できませんでした。' },
      { status: error instanceof AdminAuditUnavailable ? 503 : 400, headers });
  }
}
