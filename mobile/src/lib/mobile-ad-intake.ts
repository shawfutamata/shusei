type AdIntakeStatus = { campaignPlan?: boolean; campaignUntil?: string } | null | undefined;

/** ステータス未取得・期間終了時は受付を開かない。最終判断はサーバーが行う。 */
export function mobileAdIntakeAllowed(stats: AdIntakeStatus, now = new Date()): boolean {
  if (stats?.campaignPlan !== true || !stats.campaignUntil || !/^\d{4}-\d{2}-\d{2}$/.test(stats.campaignUntil)) return false;
  const deadline = Date.parse(`${stats.campaignUntil}T23:59:59.999+09:00`);
  if (!Number.isFinite(deadline)) return false;
  const deadlineDay = new Date(deadline).toISOString().slice(0, 10);
  return deadlineDay === stats.campaignUntil && now.getTime() <= deadline;
}
