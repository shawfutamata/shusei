/** 残りと総枠数を同じ文で出す。Web の adSlotRemainLabel と揃える。 */
export function adSlotRemainLabel(remaining: number | undefined, total: number) {
  if (remaining == null || remaining <= 0) return 'ただいま満枠です';
  return `残り ${remaining}枠 / 全${total}枠`;
}
