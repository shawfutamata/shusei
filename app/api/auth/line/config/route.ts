import { NextResponse } from 'next/server';
import { lineLiffId, lineLiffReady, lineLoginReady, lineSignupReady } from '@/app/line-auth';
export async function GET() {
  const liffId = lineLiffReady() ? lineLiffId() : '';
  return NextResponse.json({ login: lineLoginReady(), signup: lineSignupReady(), liff: Boolean(liffId), liffId }, { headers: { 'Cache-Control': 'no-store' } });
}
