import { env } from 'cloudflare:workers';
import { getAppAccess } from './app-auth';
import { isAdminEmail } from './admin-auth';
import { ownerDashboardHref } from './owner-dashboard';

export const testKey = 'owner-recommendation-test-20261204-v1';
export const expiresAt = Date.parse('2026-12-05T13:00:00Z');
export const subject = '【TASUKI・テスト】おすすめ案件のお知らせ';
export const body = 'このメールはTASUKIの配信確認用に、ご本人にだけ送るテストです。\n\n【表示例】希望業種の「動画制作」で、新しい募集がありました。\nこの募集は架空です。返信や応募は不要です。';
export async function getAuthorizedTestOwner() {
  const access = await getAppAccess();
  return access?.membership.canUseApp && ownerDashboardHref(access.user.email, isAdminEmail)
    ? access.user.email.trim().toLowerCase()
    : null;
}
export const ready = () => Date.now() < expiresAt && Boolean(env.RESEND_API_KEY && env.AUTH_FROM_EMAIL);
export async function testStatus() {
  try {
    return (await env.DB.prepare('SELECT state FROM admin_owner_mail_test WHERE id=?').bind(testKey).first<{state:string}>())?.state ?? 'unused';
  } catch { return 'unavailable'; }
}
