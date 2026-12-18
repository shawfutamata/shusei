import { NextResponse } from 'next/server';
import { getMobileBearerToken } from '@/app/app-auth';
import { getMobileSessionAccess } from '@/db/data';
import { changeMemberPreferences, PreferenceError, readPreferences } from '@/db/member-request-preferences';

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function access() {
  const token = await getMobileBearerToken();
  return token ? getMobileSessionAccess(token, { readOnly: true }) : null;
}

export async function GET(request: Request) {
  const auth = await access();
  if (!auth) return json({ error: 'アプリからログインし直してください。' }, 401);
  if (!auth.membership.canUseApp || auth.user.userId !== new URL(request.url).searchParams.get('owner')) {
    return json({ error: 'このアカウントの設定にはアクセスできません。' }, 403);
  }
  const data = await readPreferences(auth.user.userId);
  return json(data.preferences);
}

export async function POST(request: Request) {
  const auth = await access();
  if (!auth) return json({ error: 'アプリからログインし直してください。' }, 401);
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '形式が正しくありません。' }, 415);
    const body = await request.text();
    if (body.length > 10000) return json({ error: '設定が大きすぎます。' }, 413);
    const input = JSON.parse(body) as Record<string, unknown> | null;
    // owner はアカウント切り替え途中の取り違えを検知する照合用。対象は常に認証セッションから決める。
    if (!input || auth.user.userId !== input.ownerId || (!auth.membership.canUseApp && input.action !== 'disable')) {
      return json({ error: 'このアカウントの設定にはアクセスできません。' }, 403);
    }
    const data = await changeMemberPreferences(auth.user.userId, input);
    return json(data.preferences);
  } catch (error) {
    if (error instanceof PreferenceError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: '形式が正しくありません。' }, 400);
    return json({ error: '設定を保存できませんでした。' }, 503);
  }
}
