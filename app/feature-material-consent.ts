// 特集素材許諾のみの版。従来の利用規約・LINE同意の版や日時とは別に扱う。
export const FEATURE_MATERIAL_CONSENT_VERSION = '2027-01-02-v1';
export const FEATURE_MATERIAL_CONSENT_TEXT = '会員は、自ら権利を有し、または必要な許諾を得た会社・店舗・商品等の写真その他の素材について、当社がTASUKI内の特集記事等で事業を紹介する目的の範囲で無償で利用することを許諾するものとし、掲載停止を希望する場合は当社へ申し出ることができます。';
export const FEATURE_MATERIAL_CONSENT_RETRY = '登録画面を再読み込みし、特集素材の利用についてもご確認のうえ、もう一度同意してください。';
export function requireFeatureMaterialConsent(value:unknown){
  if(value!==FEATURE_MATERIAL_CONSENT_VERSION)throw new Error(FEATURE_MATERIAL_CONSENT_RETRY);
}
export type FeatureMaterialConsent = {version:string;at:string};
