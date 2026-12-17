import { NextResponse } from 'next/server';
import { getAdmin } from '@/app/admin-auth';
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
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  try {
    const text = await request.text();
    if (text.length > 100_000) throw new Error('入力が長すぎます。');
    const body = JSON.parse(text) as Record<string, unknown>;
    const action = body.action;
    if (action === 'save-template') {
      const draft = cleanMailDraft(body);
      const id = await saveMailTemplate({ ...draft, id: typeof body.id === 'string' ? body.id : '', name: String(body.name ?? '') });
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'delete-template') {
      if (typeof body.id !== 'string' || !body.id) throw new Error('テンプレートが見つかりません。');
      await deleteMailTemplate(body.id);
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'save-draft') {
      const id = await saveMailDraft({ ...cleanMailDraft(body), id: typeof body.id === 'string' ? body.id : '' }, admin.email);
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'schedule') {
      const when = parseJstDateTime(String(body.scheduledLocal ?? ''));
      if (!when) throw new Error('予約日時は、日本時間で指定してください。');
      const id = await scheduleMailCampaign({
        ...cleanMailDraft(body), id: typeof body.id === 'string' ? body.id : '', scheduledAt: when,
      }, admin.email);
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'cancel') {
      if (typeof body.id !== 'string') throw new Error('メールが見つかりません。');
      await cancelScheduledCampaign(body.id);
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'reschedule') {
      const when = parseJstDateTime(String(body.scheduledLocal ?? ''));
      if (typeof body.id !== 'string' || !when) throw new Error('予約日時は、日本時間で指定してください。');
      await rescheduleCampaign(body.id, when);
      return NextResponse.json({ ok: true, ...(await mailOverview()) });
    }
    if (action === 'copy') {
      if (typeof body.id !== 'string') throw new Error('メールが見つかりません。');
      const id = await copyCampaignDraft(body.id, admin.email);
      return NextResponse.json({ ok: true, id, ...(await mailOverview()) });
    }
    if (action === 'send-test') {
      const draft = cleanMailDraft({ ...body, audience: isMailAudience(body.audience) ? body.audience : 'active' });
      const result = await sendCampaignTest(draft, String(body.to || admin.email), admin.userId);
      return NextResponse.json(result);
    }
    if (action === 'send-now') {
      if (body.confirm !== true) throw new Error('送信する前に、対象人数を確認してください。');
      const result = await sendCampaignNow({
        ...cleanMailDraft(body),
        id: typeof body.id === 'string' ? body.id : '',
        expectedCount: Number(body.expectedCount),
      }, admin.email);
      return NextResponse.json({ ok: true, ...result, ...(await mailOverview()) });
    }
    throw new Error('操作を確認してください。');
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存できませんでした。';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
