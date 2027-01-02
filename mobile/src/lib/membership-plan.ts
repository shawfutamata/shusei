import type { MemberStats } from './api';

/** 契約と一時利用の権限は別もの。サーバー既存の実効値をそのまま利用し、端末独自の招待・日付判定をしない。 */
export type MembershipSnapshot = Pick<MemberStats,'contractedPlan'|'plan'|'paid'|'adminPlan'|'level'|'bonusPlan'|'bonusPeriodEnd'|'campaignPlan'|'campaignUntil'|'planPeriodEnd'>;

export function contractedMembershipLabel(stats: MembershipSnapshot) {
  return stats.contractedPlan === 'standard' && !stats.adminPlan ? '有料会員' : '無料会員';
}

export function dateLabel(value: string) {
  const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日` : '';
}

export function membershipNotices(stats: MembershipSnapshot) {
  const notices:string[]=[];
  if(stats.adminPlan) notices.push('運営による利用許可で、有料会員向けの機能を利用できます。');
  else if(contractedMembershipLabel(stats)==='有料会員') {
    const until=dateLabel(stats.planPeriodEnd);
    if(until) notices.push(`契約の利用期限：${until}`);
  } else {
    if(stats.campaignPlan&&stats.paid) {
      const until=dateLabel(stats.campaignUntil);
      notices.push(`無料キャンペーン${until?`（${until}まで）`:''}で、有料会員向けの機能を利用できます。`);
    }
    if(stats.bonusPlan==='standard'&&stats.paid){
      const until=dateLabel(stats.bonusPeriodEnd);
      notices.push(`紹介による利用特典${until?`（${until}まで）`:''}で、有料会員向けの機能を利用できます。`);
    }
    if(!stats.paid&&stats.level>1) notices.push('以前に獲得された機能は引き続き利用できます。');
  }
  return notices;
}

/** level は会員の表示ランクではなく、既得機能の互換性を含むサーバー実効値。 */
export function membershipFeatures(stats: Pick<MembershipSnapshot,'level'|'paid'>) {
  const extended=stats.level>=2,media=stats.level>=3;
  return {
    extended,media,
    descriptionLimit:extended?20000:600,
    recommendedIndustryLimit:extended?10:6,
    photoLimit:media?5:1,
    canExtend:extended,canPostVideo:media,canFilterBudget:media,
    canSelfOffer:stats.paid,canReadOffers:stats.paid,newChatsUnlimited:stats.paid,
  };
}

export const membershipBenefits = [
  {key:'offers',label:'届いたオファーの内容',free:'件数を確認',paid:'内容も確認',kind:'canReadOffers'},
  {key:'selfOffer',label:'自社で請け負うオファー',free:'—',paid:'利用可能',kind:'canSelfOffer'},
  {key:'chats',label:'新しくメッセージを送れる人数',free:'月3人',paid:'制限なし',kind:'newChatsUnlimited'},
  {key:'extend',label:'募集の延長（1件につき1回）',free:'—',paid:'14日延長',kind:'canExtend'},
  {key:'description',label:'案件の本文',free:'600文字',paid:'20,000文字',kind:'extended'},
  {key:'industries',label:'おすすめ業種',free:'6個',paid:'10個',kind:'extended'},
  {key:'photos',label:'掲載写真',free:'1枚',paid:'5枚',kind:'media'},
  {key:'video',label:'動画の投稿',free:'—',paid:'利用可能',kind:'canPostVideo'},
  {key:'budget',label:'予算での絞り込み',free:'—',paid:'利用可能',kind:'canFilterBudget'},
] as const;
