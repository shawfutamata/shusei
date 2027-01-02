import { env } from 'cloudflare:workers';
import { defaultProfileDesign, profilePresets, profileThemes, type ProfileDesign, type ProfilePreset, type ProfileTheme } from '@/app/profile-design';
// 遅延ロードにし、data のスキーマ初期化との循環依存を避ける。
const ensureDatabase=async()=>{await (await import('./data')).ensureDatabase();};
export class ProfileDesignError extends Error { constructor(message:string,public code=400){super(message)} }
type Row={coverKey:string;backgroundKey:string;preset:ProfilePreset;theme:ProfileTheme;version:string};
const blank:Row={coverKey:'',backgroundKey:'',preset:'blue',theme:'blue',version:''};
const select='SELECT cover_key AS coverKey,background_key AS backgroundKey,preset,theme,updated_at AS version FROM profile_designs WHERE member_id=?';
const validKey=(value:string)=>/^profile-designs\/[0-9a-f-]{36}$/.test(value);
const mediaPath=(id:string,kind:'cover'|'background',version:string)=>'/api/profile/design/image/'+encodeURIComponent(id)+'/'+kind+'?v='+encodeURIComponent(version);
function shaped(id:string,row:Row|null):ProfileDesign {
  if(!row)return defaultProfileDesign;
  return {coverUrl:validKey(row.coverKey)?mediaPath(id,'cover',row.version):'',backgroundUrl:validKey(row.backgroundKey)?mediaPath(id,'background',row.version):'',theme:profileThemes.some(x=>x.id===row.theme)?row.theme:'blue',preset:row.preset==='custom'&&(validKey(row.backgroundKey)||validKey(row.coverKey))||profilePresets.some(x=>x.id===row.preset)?row.preset:'blue',version:row.version};
}
export async function getProfileDesign(id:string){await ensureDatabase();return shaped(id,await env.DB.prepare(select).bind(id).first<Row>());}
export async function profileDesignKeys(id:string){const row=await env.DB.prepare(select).bind(id).first<Row>();return [row?.coverKey||'',row?.backgroundKey||''].filter(validKey);}
function validJpeg(b:Uint8Array){
 if(b.length<32||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
 let i=2;
 while(i+3<b.length){
  if(b[i++]!==255)return false;while(b[i]===255)i++;
  const marker=b[i++];if(marker===218||marker===217)return false;
  const size=b[i]*256+b[i+1];if(size<2||i+size>b.length)return false;
  if([192,193,194].includes(marker)){if(size<8)return false;const h=b[i+3]*256+b[i+4],w=b[i+5]*256+b[i+6];return w>0&&h>0&&w<=4096&&h<=4096&&w*h<=8000000;}
  i+=size;
 }
 return false;
}
async function upload(file:FormDataEntryValue|null){
 if(file===null)return null;if(!(file instanceof File)||file.size<3||file.size>2*1024*1024)throw new ProfileDesignError('画像は2MB以下にしてください。');
 const bytes=await file.arrayBuffer(),b=new Uint8Array(bytes);
 // 選択後に端末でJPEGへ変換する。HTML、SVG、外部URLは受け付けない。
 if(file.type!=='image/jpeg'||!validJpeg(b))throw new ProfileDesignError('JPEG画像を選択してください。');
 const key='profile-designs/'+crypto.randomUUID();await env.AVATARS.put(key,bytes,{httpMetadata:{contentType:'image/jpeg'}});return key;
}
export async function saveProfileDesign(id:string,form:FormData){
 await ensureDatabase();
 const preset=form.get('preset'),theme=form.get('theme'),version=form.get('version');
 if(typeof preset!=='string'||(!profilePresets.some(x=>x.id===preset)&&preset!=='custom')||typeof theme!=='string'||!profileThemes.some(x=>x.id===theme)||typeof version!=='string')throw new ProfileDesignError('デザイン設定を確認してください。');
 const previous=await env.DB.prepare(select).bind(id).first<Row>(),old=previous??blank;
 if(version!==old.version)throw new ProfileDesignError('別の端末で設定が変更されました。読み込み直してください。',409);
 const created:string[]=[];let cover=old.coverKey,background=old.backgroundKey;
 try{
  if(form.get('removeCover')==='1')cover='';
  if(form.get('removeBackground')==='1')background='';
  const c=await upload(form.get('cover'));if(c){created.push(c);cover=c;}
  const b=await upload(form.get('background'));if(b){created.push(b);background=b;}
  if(preset==='custom'&&!background&&!cover)throw new ProfileDesignError('背景画像を選択してください。');
  const nextVersion=crypto.randomUUID();
  const result=previous?await env.DB.prepare('UPDATE profile_designs SET cover_key=?,background_key=?,preset=?,theme=?,updated_at=? WHERE member_id=? AND updated_at=?').bind(cover,background,preset,theme,nextVersion,id,old.version).run():await env.DB.prepare('INSERT OR IGNORE INTO profile_designs (member_id,cover_key,background_key,preset,theme,updated_at) VALUES (?,?,?,?,?,?)').bind(id,cover,background,preset,theme,nextVersion).run();
  if(!result.meta.changes)throw new ProfileDesignError('別の端末で設定が変更されました。読み込み直してください。',409);
  // 新しい参照を確定してから旧画像だけを消す。
  const oldKeys=[old.coverKey,old.backgroundKey].filter(key=>validKey(key)&&key!==cover&&key!==background);
  await Promise.allSettled(oldKeys.map(key=>env.AVATARS.delete(key)));
  return shaped(id,{coverKey:cover,backgroundKey:background,preset:preset as ProfilePreset,theme:theme as ProfileTheme,version:nextVersion});
 }catch(e){await Promise.allSettled(created.map(key=>env.AVATARS.delete(key)));throw e;}
}
export async function profileDesignImage(viewer:string,id:string,kind:string){
 if(!['cover','background'].includes(kind)||!/^[A-Za-z0-9_-]{1,160}$/.test(id))return null;
 await ensureDatabase();
 const row=await env.DB.prepare(`SELECT d.cover_key AS coverKey,d.background_key AS backgroundKey FROM profile_designs d JOIN members m ON m.id=d.member_id WHERE d.member_id=?2 AND (m.membership_status='active' OR (m.membership_status='past_due' AND julianday(m.membership_period_end)>julianday('now'))) AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=?1 AND b.blocked_id=?2) OR (b.blocker_id=?2 AND b.blocked_id=?1))`).bind(viewer,id).first<{coverKey:string;backgroundKey:string}>();
 const key=kind==='cover'?row?.coverKey:row?.backgroundKey;return key&&validKey(key)?await env.AVATARS.get(key):null;
}
