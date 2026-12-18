import { NextResponse } from 'next/server';
import { runAdminManualTask } from '@/app/admin-manual-run';
import { isAutomationToken } from '@/app/automation-auth';
import { processScheduledCampaigns } from '@/db/mail-campaigns';

/**
 * 予約したお知らせ・メルマガを送る。送信中の続きもここが拾う。
 *
 * 入れるのは offer-digest と同じ2通りだけ。管理画面にログインしているか、
 * 合言葉（BACKUP_TOKEN）を持っているか。どちらでもなければ、この道があること
 * 自体を伏せる。
 */
export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  if (authorization.startsWith('Bearer ') && isAutomationToken(authorization.slice(7).trim())) {
    return NextResponse.json(await processScheduledCampaigns());
  }
  return runAdminManualTask(request, 'mail-campaigns', processScheduledCampaigns);
}
