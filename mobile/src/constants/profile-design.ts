export const profileThemes = [{id:'blue',color:'#0756a8',label:'ブルー'},{id:'sky',color:'#55bcec',label:'空色'},{id:'orange',color:'#ed6625',label:'オレンジ'},{id:'white',color:'#718096',label:'ホワイト'}] as const;
export const profilePresets=[{id:'blue',label:'ブルーウェーブ'},{id:'leaf',label:'木漏れ日'},{id:'stars',label:'星空'},{id:'silver',label:'シルバー'},{id:'rose-wave',label:'ローズウェーブ'},{id:'sakura',label:'さくら'},{id:'lavender',label:'ラベンダーミスト'},{id:'sky',label:'ブルースカイ'},{id:'navy-lines',label:'ネイビーライン'},{id:'fog',label:'スモーキーグレー'},{id:'sage',label:'セージグリーン'},{id:'botanical',label:'ボタニカル'},{id:'pearl',label:'パールホワイト'},{id:'sunset',label:'コーラルサンセット'},{id:'matte-black',label:'マットブラック'},{id:'charcoal',label:'チャコールライン'}] as const;
export type ProfileTheme=typeof profileThemes[number]['id'];
export type ProfilePreset=typeof profilePresets[number]['id']|'custom';
export type ProfileDesign={coverUrl:string;backgroundUrl:string;preset:ProfilePreset;theme:ProfileTheme;version:string};
export const defaultProfileDesign:ProfileDesign={coverUrl:'',backgroundUrl:'',preset:'blue',theme:'blue',version:''};
export const themeColor=(theme:string)=>profileThemes.find(x=>x.id===theme)?.color??profileThemes[0].color;
export const presetImage=(preset:string)=>profilePresets.some(x=>x.id===preset)?'/profile-design/presets/'+preset+'.svg':'';

// Preset selection must not implicitly remove saved images. The older cover
// field is a fallback only when the member deliberately selects their own image.
export function profileBackdrop(design:ProfileDesign=defaultProfileDesign) {
  const custom=design.backgroundUrl||design.coverUrl;
  if(design.preset==='custom'&&custom&&/^\/api\/profile\/design\/image\/[A-Za-z0-9_-]+\/(?:cover|background)(?:\?v=[A-Za-z0-9_-]+)?$/.test(custom))return {kind:'member' as const,path:custom};
  return {kind:'preset' as const,path:presetImage(design.preset)||presetImage('blue')};
}
