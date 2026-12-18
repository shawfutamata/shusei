import { NextResponse } from 'next/server';
import { getAdmin } from '@/app/admin-auth';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminAuditUnavailable, withAdminRecordAudit, type AdminAuditOperation } from '@/db/admin-record-audit';
import { cleanMailDraft, isMailAudience, parseJstDateTime } from '@/app/mail-render';
import {
  cancelScheduledCampaign, copyCampaignDraft, deleteMailTemplate, mailOverview, rescheduleCampaign,
  saveMailDraft, saveMailTemplate, scheduleMailCampaign, sendCampaignNow, sendCampaignTest,
} from '@/db/mail-campaigns';

export async function GET() {
  if (!await getAdmin()) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  return NextResponse.json(await mailOverview());
}

export async function POST(request: Request) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  try {
    const text = await request.text();
    if (text.length > 100_000) throw new Error('入力が長すぎます。');
    const body = JSON.parse(text) as Record<string, unknown>;
    const action = body.action;
    const recordId = typeof body.id === 'string' ? body.id : 'new';
    const audit = <T>(op: AdminAuditOperation, kind: string, fn: () => Promise<T>) =>
      withAdminRecordAudit({ actorId: admin.userId, operation: op, kind, recordId }, fn);
    if (action === 'save-template') {
      const draft = cleanMailDraft(body);
      const id = await audit('update', 'mail-templates', () => saveMailTemplate({ ...draft, id: recordId === 'new' ? '' : recordId, name: String(body.name ?? '') }));
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'delete-template') {
      if (typeof body.id !== 'string' || !body.id) throw new Error('テンプレートが見つかりません。');
      await audit('delete', 'mail-templates', () => deleteMailTemplate(recordId));
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'save-draft') {
      const id = await audit('update', 'mail-campaigns', () => saveMailDraft({ ...cleanMailDraft(body), id: recordId === 'new' ? '' : recordId }, admin.email));
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'schedule') {
      const when = parseJstDateTime(String(body.scheduledLocal ?? ''));
      if (!when) throw new Error('予約日時は、日本時間で指定してください。');
      const id = await audit('schedule', 'mail-campaigns', () => scheduleMailCampaign({
        ...cleanMailDraft(body), id: recordId === 'new' ? '' : recordId, scheduledAt: when,
      }, admin.email));
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'cancel') {
      if (typeof body.id !== 'string') throw new Error('メールが見つかりません。');
      await audit('cancel_schedule', 'mail-campaigns', () => cancelScheduledCampaign(recordId));
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'reschedule') {
      const when = parseJstDateTime(String(body.scheduledLocal ?? ''));
      if (typeof body.id !== 'string' || !when) throw new Error('予約日時は、日本時間で指定してください。');
      await audit('schedule', 'mail-campaigns', () => rescheduleCampaign(recordId, when));
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'copy') {
      if (typeof body.id !== 'string') throw new Error('メールが見つかりません。');
      const id = await audit('create', 'mail-campaigns', () => copyCampaignDraft(recordId, admin.email));
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'send-test') {
      const draft = cleanMailDraft({ ...body, audience: isMailAudience(body.audience) ? body.audience : 'active' });
      const result = await audit('manual_run', 'mail-campaigns', () => sendCampaignTest(draft, String(body.to || admin.email), admin.userId));
      return NextResponse.json(result);
    }
    if (action === 'send-now') {
      if (body.confirm !== true) throw new Error('送信する前に、対象人数を確認してください。');
      const result = await audit('manual_run', 'mail-campaigns', () => sendCampaignNow({
        ...cleanMailDraft(body),
        id: recordId === 'new' ? '' : recordId,
        expectedCount: Number(body.expectedCount),
      }, admin.email));
      return NextResponse.json({ ok: true, ...result, ...(await mailOverview()) });
    }
    throw new Error('操作を確認してください。');
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存できませんでした。';
    return NextResponse.json({ error: message }, { status: error instanceof AdminAuditUnavailable ? 503 : 400 });
  }
}
