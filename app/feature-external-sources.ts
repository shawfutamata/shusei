/** 公式ページと画像の完全一致で固定する。ここへの登録は利用許諾の確認とは別。
 * 個別特集への挿入は、運営が権利・埋込許可を確認したうえで明示操作する場合のみ。 */
export const featureExternalSources=[
 {key:'civi-official-restaurant',label:'Civi（運営会社公式サイト）',sourceUrl:'https://is-corporation-net.co.jp/#service-rm',imageUrl:'https://assets.studio-site.com/studio-design-asset-files/projects/nBW2pe49qv/s-880x940_v-fs_webp_7b346d43-3184-4486-be4b-13d340a618ae_small.webp'},
 {key:'wellnesslead-official-food',label:'株式会社Wellness Lead（食と栄養・公式サイト）',sourceUrl:'https://wellnesslead.jp/business/',imageUrl:'https://wellnesslead.jp/assets/img/photo/washoku-1000.webp'},
 {key:'crescent-official-sl8402',label:'株式会社クレッセント（公式販売店・SL8402）',sourceUrl:'https://salondegres.shop/?pid=190245667',imageUrl:'https://img07.shop-pro.jp/PA01335/266/product/190245667.jpg?cmsp_timestamp=20260807110904'},
 {key:'affineats-official-catering',label:'Affineats（ケータリング・公式実績）',sourceUrl:'https://www.affineats.com/work#catering-womb',imageUrl:'https://www.affineats.com/catering-womb-2.webp'},
] as const;
export function featureExternalSource(key:unknown){return featureExternalSources.find(s=>key===s.key)??null;}
