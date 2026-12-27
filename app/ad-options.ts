// トップバナーへの出稿枠。金額は app/plan-catalog.ts（Web専用）にある。
// この2つを分けているのは、画面（クライアント）から金額のファイルを
// 読まずに枠数やランク条件だけ使えるようにするため。

/**
 * 広告を出せる場所は2つ。どちらに出すかを最初に選んでもらう。
 *
 * バナーは10枠を5秒ずつ回すので、1周50秒。ホームを開いてすぐ離れる人は
 * 全部を見ない。そこで**並び順を開くたびに入れ替えている**（shuffle）ので、
 * 何度か開けば、どの枠にも先頭が回ってくる。出稿者の間で不公平にならない。
 *
 * 掲示板の上位は3枠のまま。増やすほど1枠の価値が下がるうえ、
 * 一覧の先頭が広告だらけになると掲示板として読まれなくなる。
 *
 * **業種で絞れるのは掲示板の上位だけ。** バナーは全員に同じものを出す。
 * 「10枠が5秒ずつ」で全員に届くのがバナーの値打ちなので、ここを業種で
 * 絞ると、同じ金額で届く人数だけが減る。どちらに向くかは `fit` に書いた。
 */
export const adPlacements = [
  {
    key: 'banner',
    name: '画面上部のバナー',
    where: 'ホームを開いて最初に目に入るところ',
    detail: '10枠が5秒ずつ入れ替わります。順番は開くたびに入れ替わるので、どの枠にも先頭が回ってきます。',
    /** 業種では絞り込めない枠。会員全員に同じものが出る。 */
    fit: '会員全体へ広く知っていただきたい方',
    slots: 10,
  },
  {
    key: 'list',
    name: '仕事の掲示板の上位',
    where: '仕事の掲示板のいちばん上',
    detail: '一覧の先頭3件として出ます。探している人がいちばん熱心に見ている場所です。',
    /** **業種を指定できるのはこちらだけ。** 絞れば届く人数は減るが、確度は上がる。 */
    fit: '特定の業種の方へ確実に届けたい方',
    slots: 3,
  },
] as const;

export type AdPlacement = (typeof adPlacements)[number]['key'];

export const DEFAULT_PLACEMENT: AdPlacement = 'banner';

/** その場所に同じ日へ出せる本数。これを超えるとその日は満枠。早い者勝ち。 */
export function placementSlots(placement: string) {
  return adPlacements.find((item) => item.key === placement)?.slots ?? adPlacements[0].slots;
}

/** 残りと総枠数を同じ文で出す。タイトル横の小さな「10枠」だけだと空きが読めない。 */
export function adSlotRemainLabel(remaining: number | undefined, total: number) {
  if (remaining == null || remaining <= 0) return 'ただいま満枠です';
  return `残り ${remaining}枠 / 全${total}枠`;
}

export function placementName(placement: string) {
  return adPlacements.find((item) => item.key === placement)?.name ?? adPlacements[0].name;
}

export function isAdPlacement(value: string): value is AdPlacement {
  return adPlacements.some((item) => item.key === value);
}

/** バナーが次へ送るまでの時間。10枠×5秒で1周50秒。 */
export const AD_ROTATE_MS = 5000;

/**
 * 1回の申し込みで買える最短の日数。
 *
 * **1日は受けない。** 1日だけの予約が乱立すると、カレンダーが虫食いになって
 * 空きが読めなくなる。2日あれば、飛び石で埋まっても隣と繋げて見られる。
 *
 * もとは7日だった。試しに1回出してみたい人に「まず7日ぶん」を求めるのは
 * 重く、当たった無料券（1日分・3日分）も7日ためるまで使えなかった。
 */
export const AD_MIN_DAYS = 2;

/** 1回の申し込みで選べる掲載日数の上限。ランクの特典で延びる。 */
export const AD_MAX_DAYS = 30;

/** 何日先まで申し込めるか。ランクの特典で先まで見えるようになる。 */
export const AD_DAYS_AHEAD = 60;

/** タイトルの上限。バナーの見出しになるので短く。 */
export const AD_TITLE_MAX = 30;

/** 説明文の上限。バナーは2行の要約表示、広告詳細では全文を表示する。 */
export const AD_DESCRIPTION_MAX = 200;

/** 決済されないまま押さえている枠を解放するまでの時間（分）。 */
export const AD_RESERVATION_MINUTES = 60;
