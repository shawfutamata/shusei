import { NextResponse } from 'next/server';
import { getAppAccess } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { getMailPreferences, saveMailPreferences } from '@/db/mail-campaigns';

const headers = { 'Cache-Control': 'no-store' };

function flag(value: unknown) {
  return value === true;
}

export async function GET() {
  const access = await getAppAccess();
  if (!access) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401, headers });
  return NextResponse.json(await getMailPreferences(access.user.userId), { headers });
}

export async function POST(request: Request) {
  if (!allowsCredentialedWrite(request)) {
    return NextResponse.json({ error: '送信元を確認してください。' }, { status: 403, headers });
  }
  const access = await getAppAccess();
  if (!access) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401, headers });
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('入力を確認してください。');
    const body = JSON.parse(text) as Record<string, unknown>;
    const saved = await saveMailPreferences(access.user.userId, {
      newsletter: flag(body.newsletter),
      message: flag(body.message),
      request: flag(body.request),
      offer: flag(body.offer),
    });
    return NextResponse.json(saved, { headers });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '保存できませんでした。' }, { status: 400, headers });
  }
}
