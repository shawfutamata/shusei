export function requestQuotaReached(stats: { requestLimit: number; requestsThisMonth: number } | null | undefined): boolean {
  return !!stats && stats.requestLimit >= 0 && stats.requestsThisMonth >= stats.requestLimit;
}
