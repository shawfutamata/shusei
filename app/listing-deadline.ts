/** 募集期限なしとして保存する日付。既存の日付比較を壊さないための値。 */
export const UNLIMITED_LISTING_DEADLINE = '9999-12-31';

export function isUnlimitedListingDeadline(deadline: string) {
  const value = deadline.trim();
  if (!value || value === UNLIMITED_LISTING_DEADLINE) return true;
  // 9999年のダミー値から残り日数を出さない。年が9999以上なら期限なしとして扱う。
  const year = Number(value.slice(0, 4));
  return Number.isFinite(year) && year >= 9999;
}

export function listingDeadlineLabel(deadline: string) {
  return isUnlimitedListingDeadline(deadline) ? '期限なし' : deadline.replace(/-/g, '/');
}

/** 募集中か。投稿者が終了したか、募集期限を過ぎていれば募集終了。投稿自体は残る。 */
export function isRecruiting(item: { status: string; deadline: string }, today = new Date().toISOString().slice(0, 10)) {
  return item.status === 'open' && (isUnlimitedListingDeadline(item.deadline) || item.deadline >= today);
}

export function recruitmentStatusLabel(item: { status: string; deadline: string }, today?: string) {
  return isRecruiting(item, today) ? '募集中' : '募集終了';
}

/** 案件カード右上の状態。無期限は募集中、期限ありは 〜M/Dまで、終了は募集終了。 */
export function listingCardStatusLabel(item: { status: string; deadline: string }, today = new Date().toISOString().slice(0, 10)) {
  if (!isRecruiting(item, today)) return '募集終了';
  if (isUnlimitedListingDeadline(item.deadline)) return '募集中';
  const [, month, day] = item.deadline.split('-');
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  if (!monthNumber || !dayNumber) return '募集中';
  return `〜${monthNumber}/${dayNumber}まで`;
}

export function listingDaysLeftLabel(deadline: string, daysLeft: number) {
  if (isUnlimitedListingDeadline(deadline)) return '募集中';
  return `あと${daysLeft}日`;
}
