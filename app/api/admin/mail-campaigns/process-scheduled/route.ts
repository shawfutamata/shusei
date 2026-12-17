import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { getAdmin } from '@/app/admin-auth';
import { isAutomationToken } from '@/app/automation-auth';
import { processScheduledCampaigns } from '@/db/mail-campaigns';

/**
 * 予約したお知らせ・メルマガを送る。送信中の続きもここが拾う。
 *
 * 入れるのは offer-digest と同じ2通りだけ。管理画面にログインしているか、
 * 合言葉（BACKUP_TOKEN）を持っているか。どちらでもなければ、この道があること
 * 自体を伏せる。
 */
async function allowed() {
  if (await getAdmin()) return true;
  const authorization = (await headers()).get('authorization') ?? '';
  return authorization.startsWith('Bearer ') && isAutomationToken(authorization.slice(7).trim());
}

export async function POST() {
  if (!await allowed()) return new Response('Not found', { status: 404 });
  return NextResponse.json(await processScheduledCampaigns());
}
