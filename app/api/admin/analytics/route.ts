import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { adminAnalytics } from '@/db/admin';

export async function GET(request: Request) {
  if (!await getReadOnlyAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const days = Number(new URL(request.url).searchParams.get('days') ?? 90);
  const includeTests = new URL(request.url).searchParams.get('includeTests') === '1';
  return NextResponse.json(await adminAnalytics(Number.isFinite(days) ? days : 90, includeTests, true), { headers: { 'Cache-Control': 'private, no-store' } });
}
