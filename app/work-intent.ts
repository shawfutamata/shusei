export type WorkIntent = 'offer-work' | 'seek-work';
// label は一覧・バッジ用。投稿フォームだけ formLabel で発注・受注を添える。
export const workIntentOptions = {
  'offer-work': { label: '仕事を出す', formLabel: '仕事を出す(発注する)', className: 'project', summary: '頼みたいことを投稿する', detail: '仕事をお願いする人や業者を探すとき。見積もりや相談からでも投稿できます。', example: 'ホームページを作れる人、来月引っ越し作業ができる業者を探しています。' },
  'seek-work': { label: '仕事を探す', formLabel: '仕事を探す(受注する)', className: 'collab', summary: '自社のサービスのお客様を探す', detail: '自分がサービスを提供する側で、お客様や利用者と出会いたいとき。', example: '福利厚生に導入しませんか？／BARを時間貸ししています。' },
} as const;
export const workIntentKeys: WorkIntent[] = ['offer-work', 'seek-work'];
export function workIntentFor(value: unknown): WorkIntent {
  return value === 'offer-work' ? 'offer-work' : 'seek-work';
}
export function resolveWorkPost(rawIntent: unknown, rawCategory: string): { intent?: WorkIntent; category: string } | null {
  if (rawIntent === 'offer-work' || rawIntent === 'seek-work') {
    return { intent: rawIntent, category: rawIntent === 'offer-work' ? 'project' : 'collaboration' };
  }
  // Old clients still send one of the previous categories. They cannot override an explicit saved purpose.
  if (rawIntent == null && ['project', 'collaboration', 'consultation'].includes(rawCategory)) {
    return { category: rawCategory };
  }
  return null;
}
