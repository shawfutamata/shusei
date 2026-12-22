import { NextResponse } from 'next/server';
import { getAppAccess } from '@/app/app-auth';
import { getAccountDeletionStatus, requestAccountDeletion } from '@/db/moderation';

export async function GET() {
  const access = await getAppAccess();
  if (!access) return NextResponse.json({ error: 'ログインが必要です。' }, { status: 401 });
  return NextResponse.json({ request: await getAccountDeletionStatus(access.user.userId) });
}

export async function POST() {
  const access = await getAppAccess();
  if (!access) return NextResponse.json({ error: 'ログインが必要です。' }, { status: 401 });
  try {
    return NextResponse.json(await requestAccountDeletion(access.user));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '削除の依頼を受け付けられませんでした。' }, { status: 400 });
  }
}
