import {meeting,ensureMeetings,selectedRoster} from './meetings';
import {validateAnswer,type RosterPerson} from '@/app/meeting/types';
import {rosterAnswer} from '@/app/meeting/roster';
import { env } from 'cloudflare:workers';
import { ensureDatabase, registerDirectMember, getMobileSessionAccess, hashMobileSecret, registerInvitedMember, findInviterByCode } from './data';
import { recordProductEvent } from './product-events';

const hash=hashMobileSecret;
function emailOf(raw:string) {
 const email=raw.trim().toLowerCase();
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('正しいメールアドレスを入力してください。');
 return email;
}
async function schema() {
 await ensureDatabase();
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_registration_codes (
 email TEXT PRIMARY KEY,event_id TEXT NOT NULL,code_hash TEXT NOT NULL,expires_at TEXT NOT NULL,requested_at TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,draft_id TEXT NOT NULL DEFAULT '')`).run();
 const columns=await env.DB.prepare('PRAGMA table_info(meeting_registration_codes)').all<{name:string}>();
 if(!columns.results.some(c=>c.name==='draft_id')){try{await env.DB.prepare("ALTER TABLE meeting_registration_codes ADD COLUMN draft_id TEXT NOT NULL DEFAULT ''").run();}catch(e){if(!String(e).includes('duplicate column'))throw e;}}
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_signup_drafts(id TEXT PRIMARY KEY,event_id TEXT NOT NULL,roster_id TEXT NOT NULL,profile TEXT NOT NULL,walk_in INTEGER NOT NULL,expires_at TEXT NOT NULL)`).run();
}

export async function requestMeetingCode(eventId:string,rawEmail:string,draftId='') {
 await schema();const email=emailOf(rawEmail),now=new Date().toISOString();
 if(draftId&&!await signupDraft(eventId,draftId))throw new Error('会社情報を確認し直してください。');
 if(!env.RESEND_API_KEY||!env.AUTH_FROM_EMAIL)throw new Error('メールの送信設定を確認中です。Googleで進む方法をご利用ください。');
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1_000_000).padStart(6,'0');
 const codeHash=await hash(`${eventId}:${email}:${code}`),expires=new Date(Date.now()+600_000).toISOString();
 const saved=await env.DB.prepare(`INSERT INTO meeting_registration_codes(email,event_id,code_hash,expires_at,requested_at,attempts,draft_id) VALUES (?,?,?,?,?,0,?)
 ON CONFLICT(email) DO UPDATE SET event_id=excluded.event_id,code_hash=excluded.code_hash,expires_at=excluded.expires_at,requested_at=excluded.requested_at,attempts=0,draft_id=excluded.draft_id
 WHERE meeting_registration_codes.requested_at < ?`).bind(email,eventId,codeHash,expires,now,draftId,new Date(Date.now()-60_000).toISOString()).run();
 if(!saved.meta.changes)throw new Error('認証コードは1分後に再送できます。');
 try { await sendRegistrationEmail(email, code, eventId==='direct'); }
 catch(error){await env.DB.prepare('DELETE FROM meeting_registration_codes WHERE email=? AND code_hash=?').bind(email,codeHash).run();throw error;}
}

async function sendRegistrationEmail(email:string, code:string, direct:boolean, signal?: AbortSignal) {
 const response=await fetch('https://api.resend.com/emails',{method:'POST',signal,headers:{authorization:`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({from:env.AUTH_FROM_EMAIL,to:[email],subject:direct?'TASUKI 登録認証コード':'例会アンケート・TASUKI 認証コード',html:`<h2>${direct?'TASUKIへ登録するため':'アンケートへ進むため'}の認証コード</h2><p>画面に次の6桁を入力してください。</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>有効期限は10分です。初めての方は、認証後にTASUKIの無料アカウントが作成されます。心当たりがない場合は破棄してください。</p>`})});
 if(!response.ok)throw new Error('認証メールを送信できませんでした。');
}

const nativeEmailRegistration = 'mobile-direct-email';
const nativeEmailCodeError = 'コードが正しくないか、有効期限が切れています。登録済みの場合はログイン画面からお進みください。';
const nativeEmailKey = async (email: string) => `${nativeEmailRegistration}:${await hash(`${nativeEmailRegistration}:${email}`)}`;

/** 新規登録専用。同じ表でも通常メールログイン・LINE登録・Webや例会の確認コードとは交換できない。 */
export async function requestNativeEmailSignup(input: Record<string, unknown>) {
 if(input.consent!==true||input.adult!==true)throw new Error('20歳以上であることと利用規約への同意を確認してください。');
 if(typeof input.email!=='string')throw new Error('メールアドレスを入力してください。');
 const email=emailOf(input.email),name=typeof input.name==='string'?input.name.trim():'';
 if(!name||name.length>120||/[\u0000-\u001f\u007f]/.test(name))throw new Error('お名前を120文字以内で入力してください。');
 const invite=typeof input.invite==='string'?input.invite.trim().toUpperCase().slice(0,16):'';
 await schema();
 if(invite&&!await findInviterByCode(invite))throw new Error('紹介リンクが無効です。');
 const draftId=crypto.randomUUID();
 // 既存会員には確認メールも登録セッションも発行しない。返答で会員の有無は明示しない。
 if(await env.DB.prepare('SELECT 1 FROM members WHERE lower(email)=?').bind(email).first()) return { draftId };
 const key=await nativeEmailKey(email), now=Date.now(), requested=new Date(now).toISOString();
 let random: number;
 do { random=crypto.getRandomValues(new Uint32Array(1))[0]; } while(random>=4294000000);
 const code=String(random%1000000).padStart(6,'0'), codeHash=await hash(`${key}:${draftId}:${code}`);
 const result=await env.DB.batch([
  env.DB.prepare('DELETE FROM meeting_signup_drafts WHERE event_id=? AND expires_at<?').bind(nativeEmailRegistration,requested),
  env.DB.prepare('DELETE FROM meeting_registration_codes WHERE event_id=? AND expires_at<?').bind(nativeEmailRegistration,requested),
  env.DB.prepare(`INSERT INTO meeting_registration_codes(email,event_id,code_hash,expires_at,requested_at,attempts,draft_id)
    VALUES (?,?,?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET event_id=excluded.event_id,code_hash=excluded.code_hash,
      expires_at=excluded.expires_at,requested_at=excluded.requested_at,attempts=0,draft_id=excluded.draft_id
    WHERE meeting_registration_codes.requested_at < ?`)
    .bind(key,nativeEmailRegistration,codeHash,new Date(now+600_000).toISOString(),requested,draftId,new Date(now-60_000).toISOString()),
  env.DB.prepare(`INSERT INTO meeting_signup_drafts(id,event_id,roster_id,profile,walk_in,expires_at)
    SELECT ?,?,'',?,1,? WHERE EXISTS (SELECT 1 FROM meeting_registration_codes WHERE email=? AND event_id=? AND draft_id=?)`)
    .bind(draftId,nativeEmailRegistration,JSON.stringify({name,invite,profileDeferred:true,adultConfirmed:true,consentedAt:requested}),
      new Date(now+600_000).toISOString(),key,nativeEmailRegistration,draftId),
 ]);
 if(!result[2].meta.changes)throw new Error('認証コードは1分後に再送できます。');
 try { await sendRegistrationEmail(email,code,true,AbortSignal.timeout(10_000)); }
 catch {
  // 結果が不明な送信を自動でやり直さず、このコードだけを失効。1分の再送制限は残す。
  await env.DB.prepare('UPDATE meeting_registration_codes SET attempts=5 WHERE email=? AND event_id=? AND draft_id=? AND code_hash=?')
   .bind(key,nativeEmailRegistration,draftId,codeHash).run();
  throw new Error('確認メールを送信できませんでした。1分後に再試行してください。');
 }
 return { draftId };
}

export async function verifyNativeEmailSignup(rawEmail: string, draftId: string, code: string) {
 const email=emailOf(rawEmail);
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(draftId)||!/^\d{6}$/.test(code))throw new Error(nativeEmailCodeError);
 await schema();
 const now=new Date().toISOString(),key=await nativeEmailKey(email),codeHash=await hash(`${key}:${draftId}:${code}`);
 // コードの照合と消費は同じDB操作。別の下書きでは成功も失敗回数の消費もできない。
 const consumed=await env.DB.prepare(`DELETE FROM meeting_registration_codes WHERE email=? AND event_id=? AND draft_id=? AND code_hash=?
   AND expires_at>? AND attempts<5 RETURNING draft_id AS draftId`).bind(key,nativeEmailRegistration,draftId,codeHash,now).first<{draftId:string}>();
 if(!consumed){
  await env.DB.prepare('UPDATE meeting_registration_codes SET attempts=attempts+1 WHERE email=? AND event_id=? AND draft_id=? AND expires_at>? AND attempts<5')
   .bind(key,nativeEmailRegistration,draftId,now).run();
  throw new Error(nativeEmailCodeError);
 }
 const draft=await env.DB.prepare(`DELETE FROM meeting_signup_drafts WHERE id=? AND event_id=? AND expires_at>?
   RETURNING roster_id AS rosterId, profile, walk_in AS walkIn`).bind(draftId,nativeEmailRegistration,now).first<{rosterId:string;profile:string;walkIn:number}>();
 if(!draft)throw new Error(nativeEmailCodeError);
 const profile=JSON.parse(draft.profile) as { name?: unknown; consentedAt?: unknown; adultConfirmed?: unknown };
 if(typeof profile.name!=='string'||typeof profile.consentedAt!=='string'||profile.adultConfirmed!==true)throw new Error(nativeEmailCodeError);
 return startMeetingAccount(email,profile.name,'direct',draftId,draft,true);
}
/** Called only after Google or email ownership has been verified. Attendance controls event activation. */
export async function startMeetingAccount(rawEmail:string,name='',eventId='',draftId='', consumedNativeDraft?: {profile: string; rosterId: string; walkIn: number}, mustBeNew=false) {
 await ensureDatabase();const email=emailOf(rawEmail);
 const draft=consumedNativeDraft ?? (draftId?await signupDraft(eventId,draftId):null);
 if(draftId&&!draft)throw new Error('会社情報を確認し直してください。');
 const directProfile=eventId==='direct'&&draft?JSON.parse(draft.profile):null;
 if(directProfile?.nativeRegistration&&!consumedNativeDraft)throw new Error('アプリから登録をやり直してください。');
 if(draft?.rosterId&&eventId!=='direct'){await ensureMeetings();const owner=await env.DB.prepare('SELECT m.email FROM meeting_member_links l JOIN members m ON m.id=l.member_id WHERE l.event_id=? AND l.roster_id=?').bind(eventId,draft.rosterId).first<{email:string}>();if(owner&&owner.email!==email)throw new Error('この方は登録済みです。登録したアカウントでお進みください。');}
 const inviter=directProfile?.invite?await findInviterByCode(directProfile.invite):null;
 if(directProfile?.invite&&!inviter)throw new Error('紹介リンクを確認してください。');
 let registered;
 if(mustBeNew){
  if(eventId!=='direct'||!consumedNativeDraft||directProfile?.adultConfirmed!==true)throw new Error(nativeEmailCodeError);
  const now=new Date().toISOString();
  // 本人確認は通知購読への同意ではない。既存会員の行は挿入・更新いずれもしない。
  registered=await env.DB.prepare(`INSERT INTO members
    (id,email,display_name,membership_status,membership_source,invited_by,activated_at,created_at,
      mail_on_message,mail_on_request,mail_on_offer,mail_on_newsletter)
    SELECT ?,?,?,'active',?,?,?,?,0,0,0,0 WHERE NOT EXISTS (SELECT 1 FROM members WHERE lower(email)=?)
    RETURNING id`).bind(`${inviter?'invited':'signup'}-${crypto.randomUUID()}`,email,name,
      inviter?'direct_contract':'lp_signup',inviter?.id||'',now,now,email).first<{id:string}>();
 }else{
  const invited=directProfile?.invite?await registerInvitedMember(email,name,directProfile.invite):null;
  registered=invited&&!invited.alreadyMember?invited:await registerDirectMember(email,name,eventId==='direct'&&Boolean(draft));
 }
 if(registered&&eventId&&eventId!=='direct')await env.DB.prepare("UPDATE members SET membership_source='meeting_signup' WHERE email=? AND membership_source='lp_signup'").bind(email).run();
 if(mustBeNew&&!registered)throw new Error(nativeEmailCodeError);
 const member=await env.DB.prepare('SELECT id,membership_status AS status FROM members WHERE email=?').bind(email).first<{id:string;status:string}>();
 if(!member)throw new Error('登録できませんでした。もう一度お試しください。');
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const expiresAt=new Date(Date.now()+30*86400_000).toISOString();
 // Reuse the normal session store without changing a suspended or canceled membership.
 await env.DB.prepare('INSERT INTO mobile_sessions (token_hash,member_id,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?)').bind(await hash(token),member.id,expiresAt,new Date().toISOString(),new Date().toISOString()).run();
 const access=await getMobileSessionAccess(token);
 if(!access||(!access.membership.canUseApp&&member.status!=='invited')) {
  await env.DB.prepare('DELETE FROM mobile_sessions WHERE token_hash=?').bind(await hash(token)).run();
  throw new Error('このアカウントは利用できません。運営へお問い合わせください。');
 }
 if(draftId){
  const draft=consumedNativeDraft ?? await signupDraft(eventId,draftId);
  if(!draft){await env.DB.prepare('DELETE FROM mobile_sessions WHERE token_hash=?').bind(await hash(token)).run();throw new Error('会社情報の確認期限が切れています。');}
  try{if(eventId==='direct'){
    // Existing members keep their established profiles and membership status.
    if(registered&&!directProfile.profileDeferred)await env.DB.prepare('UPDATE members SET display_name=?,company=?,primary_industry=?,company_pr=?,business_area=?,venue=? WHERE id=?').bind(directProfile.name,directProfile.company,directProfile.industry,directProfile.services,directProfile.area,directProfile.venue||'',member.id).run();
   }else await saveMeetingProfile(eventId,member.id,{rosterId:draft.rosterId,walkIn:draft.walkIn===1,profile:JSON.parse(draft.profile)},true);}
  catch(error){await env.DB.prepare('DELETE FROM mobile_sessions WHERE token_hash=?').bind(await hash(token)).run();throw error;}
 }
 return {token,expiresAt,newMemberId:registered?member.id:''};
}
export async function verifyMeetingCode(eventId:string,rawEmail:string,code:string) {
 await schema();const email=emailOf(rawEmail);
 if(!/^\d{6}$/.test(code))throw new Error('6桁の認証コードを入力してください。');
 const now=new Date().toISOString(),codeHash=await hash(`${eventId}:${email}:${code}`);
 const consumed=await env.DB.prepare(`DELETE FROM meeting_registration_codes WHERE email=? AND event_id=? AND code_hash=? AND expires_at>? AND attempts<5 RETURNING email,draft_id AS draftId`).bind(email,eventId,codeHash,now).first<{email:string;draftId:string}>();
 if(!consumed){
  await env.DB.prepare('UPDATE meeting_registration_codes SET attempts=attempts+1 WHERE email=? AND event_id=?').bind(email,eventId).run();
  throw new Error('コードが違うか、有効期限が切れています。確認または再送してください。');
 }
 return startMeetingAccount(email,'',eventId,consumed.draftId);
}

export type MeetingProfile = {rosterId:string;profile:RosterPerson;walkIn:boolean;answerId:string};
export async function meetingMemberProfile(eventId:string,memberId:string):Promise<MeetingProfile|null> {
 await ensureMeetings();
 const row=await env.DB.prepare('SELECT roster_id AS rosterId,profile,walk_in AS walkIn,answer_id AS answerId FROM meeting_member_links WHERE event_id=? AND member_id=?').bind(eventId,memberId).first<{rosterId:string;profile:string;walkIn:number;answerId:string}>();
 return row?{...row,walkIn:row.walkIn===1,profile:JSON.parse(row.profile)}:null;
}
async function checkedProfile(eventId:string,input:Record<string,unknown>) {
 const event=eventId==='direct'?{id:'direct',venue:''}:await meeting(eventId);if(!event)throw new Error('アンケートが見つかりません。');
 const rosterId=typeof input.rosterId==='string'?input.rosterId:'';
 const base=rosterId&&eventId!=='direct'?await selectedRoster(eventId,rosterId,true):null;
 if(rosterId&&!base)throw new Error('名簿からご本人を選んでください。');
 if(!base&&input.walkIn!==true)throw new Error('会社名とご本人を選んでください。');
 const raw=input.profile as Record<string,unknown>;
 if(!raw||typeof raw!=='object')throw new Error('会社情報を確認してください。');
 const values=Object.fromEntries(['name','company','industry','services','area'].map(k=>[k,typeof raw[k]==='string'?raw[k]:base?.[k as keyof RosterPerson]||''])) as unknown as RosterPerson;
 const profile=validateAnswer(rosterAnswer({...values,table:''},''),true);
 const invite=eventId==='direct'&&typeof input.invite==='string'?input.invite.trim().toUpperCase().slice(0,16):'';
 if(invite&&!await findInviterByCode(invite))throw new Error('紹介リンクが無効です。');
 if(profile.services.length<2)throw new Error('事業内容を入力してください。');
 return {event,rosterId,walkIn:!base,profile:{...profile,table:'',...(eventId==='direct'?{invite,venue:typeof input.venue==='string'?input.venue.trim().slice(0,120):''}:{})}};
}
/** LPでは同じ会社情報を二度入力させず、認証後のプロフィール設定にまとめる。 */
export async function createDirectSignupDraft(input:Record<string,unknown>, nativeRegistration?: { appState: string; iv: string; ciphertext: string }) {
 if(input.consent!==true)throw new Error('規約への同意をご確認ください。');
 if(input.authProvider==='line'&&input.lineConsent!==true)throw new Error('LINE情報の取得・保存への同意をご確認ください。');
 await schema();
 const invite=typeof input.invite==='string'?input.invite.trim().toUpperCase().slice(0,16):'';
 if(invite&&!await findInviterByCode(invite))throw new Error('紹介リンクが無効です。');
 const id=crypto.randomUUID();
 // 同意と紹介コードだけを短期間預かる。会員作成は従来どおり本人認証後に限る。
 await env.DB.batch([
  env.DB.prepare('DELETE FROM meeting_signup_drafts WHERE expires_at<?').bind(new Date().toISOString()),
  env.DB.prepare('INSERT INTO meeting_signup_drafts VALUES(?,?,?,?,?,?)').bind(id,'direct','',JSON.stringify({profileDeferred:true,invite,...(nativeRegistration ? {nativeRegistration} : {}),lineConsent:input.authProvider==='line'&&input.lineConsent===true,mailConsent:input.authProvider==='line'&&input.mailConsent===true}),1,new Date(Date.now()+1200000).toISOString()),
 ]);
 return id;
}
export async function createSignupDraft(eventId:string,input:Record<string,unknown>) {
 await schema();const data=await checkedProfile(eventId,input),id=crypto.randomUUID();
 await env.DB.batch([env.DB.prepare('DELETE FROM meeting_signup_drafts WHERE expires_at<?').bind(new Date().toISOString()),env.DB.prepare('INSERT INTO meeting_signup_drafts VALUES(?,?,?,?,?,?)').bind(id,eventId,data.rosterId,JSON.stringify(data.profile),data.walkIn?1:0,new Date(Date.now()+1200000).toISOString())]);
 return id;
}
/** アプリの同じ登録下書きで再登録されないよう、本人認証後に照合と消費を原子的に行う。 */
export async function consumeNativeGoogleSignupDraft(id: string, appState: string) {
 await schema();
 return env.DB.prepare(`DELETE FROM meeting_signup_drafts WHERE event_id='direct' AND id=? AND expires_at>?
   AND json_extract(profile,'$.nativeRegistration.appState')=?
   RETURNING roster_id AS rosterId, profile, walk_in AS walkIn`)
   .bind(id,new Date().toISOString(),appState).first<{rosterId:string;profile:string;walkIn:number}>();
}

export async function signupDraft(eventId:string,id:string) {
 await schema();
 return env.DB.prepare('SELECT roster_id AS rosterId,profile,walk_in AS walkIn FROM meeting_signup_drafts WHERE event_id=? AND id=? AND expires_at>?').bind(eventId,id,new Date().toISOString()).first<{rosterId:string;profile:string;walkIn:number}>();
}
export async function saveMeetingProfile(eventId:string,memberId:string,input:Record<string,unknown>,consent:boolean) {
 if(!consent)throw new Error('会社情報の保存に同意してください。');
 await ensureDatabase();await ensureMeetings();const data=await checkedProfile(eventId,input);
 const prior=await meetingMemberProfile(eventId,memberId);
 if(prior&&prior.rosterId!==data.rosterId)throw new Error('登録済みのお名前は変更できません。受付係にご相談ください。');
 const member=await env.DB.prepare('SELECT membership_status AS status FROM members WHERE id=?').bind(memberId).first<{status:string}>();
 if(!member||!['active','invited','past_due'].includes(member.status))throw new Error('このアカウントは利用できません。');
 if(prior?.answerId)throw new Error('回答後の会社情報変更は受付係にご相談ください。希望は締切まで編集できます。');
 try{await env.DB.batch([
  env.DB.prepare(`INSERT INTO meeting_member_links(event_id,member_id,roster_id,profile,walk_in) VALUES(?,?,?,?,?) ON CONFLICT(event_id,member_id) DO UPDATE SET profile=excluded.profile,walk_in=excluded.walk_in WHERE meeting_member_links.answer_id='' AND meeting_member_links.roster_id=excluded.roster_id`).bind(eventId,memberId,data.rosterId,JSON.stringify(data.profile),data.walkIn?1:0),
  env.DB.prepare(`UPDATE members SET display_name=?,company=?,venue=?,business_area=?,primary_industry=?,company_pr=? WHERE id=?`).bind(data.profile.name,data.profile.company,data.event.venue,data.profile.area,data.profile.industry,data.profile.services,memberId),
 ]);}catch(error){if(String(error).includes('UNIQUE'))throw new Error('この方は登録済みです。登録したアカウントで進むか、受付係にご相談ください。');throw error;}
 await recordProductEvent(memberId,'meeting_joined',eventId).catch(() => console.error('Meeting conversion event could not be recorded'));
 return data;
}
export async function activateMeetingMember(memberId:string,eventId:string) {
 await ensureDatabase();await ensureMeetings();
 // Only meeting registrations linked to their own submitted answer can be activated. Suspended/canceled accounts remain unchanged.
 await env.DB.prepare(`UPDATE members SET membership_status='active',activated_at=? WHERE id=? AND membership_status='invited' AND membership_source='meeting_signup' AND EXISTS(SELECT 1 FROM meeting_member_links l JOIN meeting_answers a ON a.id=l.answer_id WHERE l.member_id=members.id AND l.event_id=? AND a.event_id=?)`).bind(new Date().toISOString(),memberId,eventId,eventId).run();
}
