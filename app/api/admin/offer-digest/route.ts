import { NextResponse } from 'next/server';
import { runAdminManualTask } from '@/app/admin-manual-run';
import { isAutomationToken } from '@/app/automation-auth';
import { sendPendingOfferDigest } from '@/db/data';

/**
 * 夜（21時ごろ）に、その日の2件目以降のオファーをまとめて送る。
 *
 * 入れるのは backup と同じ2通りだけ。**管理者としてログインしているか、
 * 合言葉（BACKUP_TOKEN）を持っているか。** 合言葉は毎日の自動実行
 * （GitHub Actions）のためのもの。どちらでもなければ、この道があること
 * 自体を伏せる（401ではなく404を返す）。
 */
export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  if (authorization.startsWith('Bearer ') && isAutomationToken(authorization.slice(7).trim())) {
    return NextResponse.json(await sendPendingOfferDigest());
  }
  return runAdminManualTask(request, 'offer-digest', sendPendingOfferDigest);
}
