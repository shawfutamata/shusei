import { adminMeetingSummaries } from '@/db/meetings';
import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { adminAds, adminFeedback, adminMatchingSurveys, adminMembers, adminRequestReports, adminRequests, adminSummary } from '@/db/admin';
import { adminDeletionRequests, adminMemberReports } from '@/db/moderation';
import { gachaSummary } from '@/db/data';

// 管理画面の中身をまとめて返す。**入口はここで一度だけ確かめる。**
export async function GET(request: Request) {
  if (!await getReadOnlyAdmin()) return NextResponse.json({ error: '権限がありません。' }, { status: 404 });
  const keyword = new URL(request.url).searchParams.get('q') ?? '';
  const [summary, members, requests, ads, feedback, reports, surveys, gacha, meetings, memberReports, deletions] = await Promise.all([
    adminSummary(true), adminMembers(keyword, 200, true), adminRequests(keyword, 200, true), adminAds(100, true), adminFeedback(100, true), adminRequestReports(200, true), adminMatchingSurveys(200, true), gachaSummary(true), adminMeetingSummaries(undefined, true), adminMemberReports(200, true), adminDeletionRequests(200, true),
  ]);
  return NextResponse.json({ summary, members, requests, ads, feedback, reports, surveys, gacha, meetings, memberReports, deletions }, { headers: { 'Cache-Control': 'private, no-store' } });
}
