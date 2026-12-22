import { NextResponse } from 'next/server';
import { getMobileBearerToken } from '@/app/app-auth';
import { getMobileSessionAccess } from '@/db/data';
import { requestAccountDeletion } from '@/db/moderation';

export async function DELETE() {
  const token = await getMobileBearerToken();
  const access = token ? await getMobileSessionAccess(token) : null;
  if (!access) return NextResponse.json({ error: 'アプリからログインし直してください。' }, { status: 401 });
  try {
    return NextResponse.json(await requestAccountDeletion(access.user));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '削除の依頼を受け付けられませんでした。' }, { status: 400 });
  }
}
