/** 掲載期限なしとして保存する日付。一覧の絞り込みは日付比較のまま動かす。 */
export const UNLIMITED_LISTING_DEADLINE = '9999-12-31';

/** サービス全体の累計がこの件数までは、案件に掲載期限を付けない。 */
export const LISTING_NO_EXPIRY_LIMIT = 100;

export function isUnlimitedListingDeadline(deadline: string) {
  return deadline === UNLIMITED_LISTING_DEADLINE;
}

export function listingDeadlineLabel(deadline: string) {
  return isUnlimitedListingDeadline(deadline) ? '期限なし' : deadline.replace(/-/g, '/');
}

export function listingDaysLeftLabel(deadline: string, daysLeft: number) {
  return isUnlimitedListingDeadline(deadline) ? '期限なし' : `あと${daysLeft}日`;
}
