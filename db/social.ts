import { env } from 'cloudflare:workers';
import { ensureDatabase, sendMatchingPushNotifications, sendMatchingMobileNotifications } from './data';
import { featureImages,adminFeatureImages,adminFeatureRequests,prepareFeatureImages,FeatureImageError } from './feature-images';
import { recordFollowPublication } from './follow-notifications';
import { serviceUrl } from '@/app/brand';
import { isSocialStamp, socialStampVersion } from '@/app/social-stamps';
import { objectionableContentMessage } from '@/app/request-policy';
import { socialImageHeader, SOCIAL_IMAGE_HEADER_LIMIT } from './social-image-info';

export class SocialError extends Error { constructor(message: string, public code = 400) { super(message); } }
export const imagePath = (id: string) => id ? '/api/social/image/' + id : '';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const active = (alias: string) => `(${alias}.membership_status='active' OR (${alias}.membership_status='past_due' AND julianday(${alias}.membership_period_end)>julianday('now')))`;
const notBlocked = (expr: string) => `NOT EXISTS (SELECT 1 FROM member_blocks b WHERE (b.blocker_id=?1 AND b.blocked_id=${expr}) OR (b.blocked_id=?1 AND b.blocker_id=${expr}))`;
const visible = `(p.status='published' AND ${active('m')} OR (p.status='draft' AND p.author_id=?1)) AND ${notBlocked('p.author_id')}`;
const base = `SELECT p.id,p.author_id AS authorId,m.display_name AS authorName,m.company,m.primary_industry AS industry,m.avatar_key AS avatarKey,m.avatar_version AS avatarVersion,p.title,p.body,COALESCE(p.image_id,'') AS imageId,p.visibility,p.status,p.created_at AS createdAt,p.updated_at AS updatedAt, EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=?1 AND f.author_id=p.author_id) AS following FROM social_posts p JOIN members m ON m.id=p.author_id`;
type Row = {id:string;authorId:string;authorName:string;company:string;industry:string;avatarKey:string;avatarVersion:number;title:string;body:string;imageId:string;visibility:string;status:string;createdAt:string;updatedAt:string;following:number};
const rowFor = (viewer:string,id:string) => env.DB.prepare(`${base} WHERE p.id=?2 AND ${visible}`).bind(viewer,id).first<Row>();
const required = async (viewer:string,id:string) => { const p=await rowFor(viewer,id); if(!p) throw new SocialError('記事が見つかりません。',404); return p; };
const published = async (viewer:string,id:string) => { const p=await required(viewer,id); if(p.status!=='published')throw new SocialError('公開記事ではありません。',404); return p; };
function asText(v:unknown,max:number,required=false) { if(typeof v!=='string') { if(required)throw new SocialError('入力内容を確認してください。'); return ''; } const trimmed=v.trim(); if(trimmed.length>max || required&&!trimmed)throw new SocialError('入力内容の長さを確認してください。'); return trimmed; }
function checkContent(s:string){const error=objectionableContentMessage(s);if(error)throw new SocialError(error);}
function idOf(v:unknown){if(typeof v!=='string'||!uuid.test(v))throw new SocialError('対象を確認してください。');return v;}
function bool(v:unknown){if(typeof v!=='boolean')throw new SocialError('入力内容を確認してください。');return v;}
async function postShapes(viewer:string, posts:Row[],stamps=0) {
  if(!posts.length)return [];
  const ids=posts.map(p=>p.id),placeholders=ids.map((_,i)=>'?'+(i+2)).join(',');
  const [react,comments]=await Promise.all([
    env.DB.prepare(`SELECT r.post_id AS postId,r.emoji,COUNT(*) AS count,MAX(r.member_id=?1) AS reacted FROM social_reactions r JOIN members a ON a.id=r.member_id WHERE r.post_id IN (${placeholders}) AND ${active('a')} AND ${notBlocked('r.member_id')} GROUP BY r.post_id,r.emoji ORDER BY count DESC,r.emoji`).bind(viewer,...ids).all<{postId:string;emoji:string;count:number;reacted:number}>(),
    env.DB.prepare(`SELECT postId,n,id,authorId,authorName,avatarKey,avatarVersion,body,createdAt FROM (SELECT c.post_id AS postId,COUNT(*) OVER (PARTITION BY c.post_id) AS n,ROW_NUMBER() OVER (PARTITION BY c.post_id ORDER BY c.created_at DESC,c.id DESC) AS rn,c.id,c.author_id AS authorId,a.display_name AS authorName,a.avatar_key AS avatarKey,a.avatar_version AS avatarVersion,substr(c.body,1,160) AS body,c.created_at AS createdAt FROM social_comments c JOIN members a ON a.id=c.author_id WHERE c.post_id IN (${placeholders}) AND c.hidden=0 AND ${active('a')} AND ${notBlocked('c.author_id')}) WHERE rn=1`).bind(viewer,...ids).all<{postId:string;n:number;id:string;authorId:string;authorName:string;avatarKey:string;avatarVersion:number;body:string;createdAt:string}>()]);
  const reactionsByPost=new Map<string,{emoji:string;count:number;reacted:boolean}[]>();
  for(const {postId,emoji,count,reacted} of react.results){
    // 旧版アプリは猫24種までしか描画できないため、対応版にだけ新作を渡す。
    if(isSocialStamp(emoji)&&(stamps===0||(stamps===1&&!emoji.startsWith("stamp:cat-"))))continue;
    const list=reactionsByPost.get(postId)??[];list.push({emoji,count,reacted:!!reacted});reactionsByPost.set(postId,list);
  }
  const latestComments=new Map(comments.results.map(c=>[c.postId,c]));
  return posts.map(p=>{
    const reactions=reactionsByPost.get(p.id)??[],heart=reactions.find(x=>x.emoji==='❤️');
    const {avatarKey,avatarVersion,imageId,following,...rest}=p;
    return {...rest,avatarUrl:avatarKey?'/api/avatar/'+encodeURIComponent(p.authorId)+'?v='+avatarVersion:'',imageUrl:imagePath(imageId),following:!!following,likeCount:heart?.count??0,liked:heart?.reacted??false,commentCount:latestComments.get(p.id)?.n??0,latestComment:(()=>{const c=latestComments.get(p.id);return c?{id:c.id,authorId:c.authorId,authorName:c.authorName,body:c.body,createdAt:c.createdAt,avatarUrl:c.avatarKey?'/api/avatar/'+encodeURIComponent(c.authorId)+'?v='+c.avatarVersion:''}:null})(),reactions,canEdit:p.authorId===viewer,shareUrl:p.visibility==='public'&&p.status==='published'?serviceUrl+'/articles/'+p.id:''};
  });
}
async function postShape(viewer:string,p:Row,stamps=0){return (await postShapes(viewer,[p],stamps))[0]!;}
export async function listSocial(viewer:string,query:URLSearchParams) {
  await ensureDatabase();
  const scope=query.get('scope')||'all';
  if(!['all','following','mine','author','popular'].includes(scope))throw new SocialError('表示条件を確認してください。');
  const author=asText(query.get('authorId'),150);
  const q=asText(query.get('q'),100);
  const cursor=query.get('cursor')||'';
  let cursorDate='',cursorId='',cursorScore=0;
  if(cursor){try{[cursorDate,cursorId,cursorScore=0]=JSON.parse(atob(cursor));if(!Number.isFinite(Date.parse(cursorDate))||!uuid.test(cursorId)||!Number.isInteger(cursorScore)||cursorScore<0)throw Error();}catch{throw new SocialError('ページを読み込めません。');}}
  const limit=Math.min(40,Math.max(1,Number.parseInt(query.get('limit')||'20',10)||20));
  const filters:string[]=[visible,scope==='mine'?'p.author_id=?1':"p.status='published'"];
  const values:(string|number)[]=[viewer];
  const bind=(val:string|number)=>{values.push(val);return '?'+values.length;};
  if(scope==='author')filters.push('p.author_id='+bind(author));
  if(scope==='following')filters.push('EXISTS (SELECT 1 FROM social_follows f WHERE f.follower_id=?1 AND f.author_id=p.author_id)');
  if(q){const token=bind(q);filters.push(`(instr(lower(p.title),lower(${token}))>0 OR instr(lower(p.body),lower(${token}))>0 OR instr(lower(m.company),lower(${token}))>0 OR instr(lower(m.display_name),lower(${token}))>0)`);}
  const popular=scope==='popular';
  const score=`((SELECT COUNT(*) FROM social_reactions r JOIN members a ON a.id=r.member_id WHERE r.post_id=p.id AND ${active('a')} AND ${notBlocked('r.member_id')})+(SELECT COUNT(*) FROM social_comments c JOIN members a ON a.id=c.author_id WHERE c.post_id=p.id AND c.hidden=0 AND ${active('a')} AND ${notBlocked('c.author_id')}))`;
  if(cursor){const d=bind(cursorDate),id=bind(cursorId);const tie=`(p.created_at<${d} OR (p.created_at=${d} AND p.id<${id}))`;if(popular){const n=bind(cursorScore);filters.push(`(${score}<${n} OR (${score}=${n} AND ${tie}))`);}else filters.push(tie);}
  const rankedBase=popular?base.replace(' FROM social_posts p',`, ${score} AS popularity FROM social_posts p`):base;
  const rows=(await env.DB.prepare(`${rankedBase} WHERE ${filters.join(' AND ')} ORDER BY ${popular?'popularity DESC,':''}p.created_at DESC,p.id DESC LIMIT ${bind(limit+1)}`).bind(...values).all<Row & {popularity?:number}>()).results;
  const selected=rows.slice(0,limit);const last=selected.at(-1);
  const following=scope==='author'?!!(await env.DB.prepare(`SELECT 1 FROM social_follows f JOIN members m ON m.id=f.author_id WHERE f.follower_id=?1 AND f.author_id=?2 AND ${active('m')} AND ${notBlocked('f.author_id')}`).bind(viewer,author).first()):false;
  return {posts:await postShapes(viewer,selected,socialStampVersion(query.get('stamps'))),nextCursor:rows.length>limit&&last?btoa(JSON.stringify([last.createdAt,last.id,last.popularity??0])):null,following};
}
export async function socialDetail(viewer:string,id:string,stamps=0){
  await ensureDatabase();const p=await required(viewer,id);
  const comments=(await env.DB.prepare(`SELECT c.id,c.author_id AS authorId,a.display_name AS authorName,a.avatar_key AS avatarKey,a.avatar_version AS avatarVersion,c.body,c.created_at AS createdAt FROM social_comments c JOIN members a ON a.id=c.author_id WHERE c.post_id=?2 AND c.hidden=0 AND ${active('a')} AND ${notBlocked('c.author_id')} ORDER BY c.created_at ASC LIMIT 200`).bind(viewer,id).all<{id:string;authorId:string;authorName:string;avatarKey:string;avatarVersion:number;body:string;createdAt:string}>()).results.map(({avatarKey,avatarVersion,...c})=>({...c,avatarUrl:avatarKey?'/api/avatar/'+encodeURIComponent(c.authorId)+'?v='+avatarVersion:'',canDelete:c.authorId===viewer||p.authorId===viewer}));
  return {post:await postShape(viewer,p,stamps),comments};
}
function emojiValue(value:unknown){if(isSocialStamp(value))return value;if(typeof value!=='string'||value.length>32||!/^\p{Extended_Pictographic}(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D])*$/u.test(value))throw new SocialError('絵文字を選択してください。');return value==='❤'?'❤️':value;}
export async function socialAction(viewer:string,input:Record<string,unknown>){
  await ensureDatabase();const now=new Date().toISOString();
  switch(input.action){
    case 'save':{
      const status=input.status,visibility=input.visibility;
      if(status!=='draft'&&status!=='published'||visibility!=='members'&&visibility!=='public')throw new SocialError('公開設定を確認してください。');
      const title=asText(input.title,120,status==='published'),body=asText(input.body,6000,status==='published');checkContent(title+' '+body);
      let imageId:string|null=null;
      if(input.imageUrl){const url=asText(input.imageUrl,200);imageId=idOf(url.replace(/^\/api\/social\/image\//,''));if(url!==imagePath(imageId)||!await env.DB.prepare('SELECT 1 FROM social_images WHERE id=? AND owner_id=?').bind(imageId,viewer).first())throw new SocialError('画像を確認してください。');}
      const id=input.id?idOf(input.id):crypto.randomUUID();
      if(input.id){const r=await env.DB.prepare("UPDATE social_posts SET title=?,body=?,image_id=?,visibility=?,status=?,updated_at=? WHERE id=? AND author_id=? AND status IN ('draft','published')").bind(title,body,imageId,visibility,status,now,id,viewer).run();if(!r.meta.changes)throw new SocialError('編集できません。',404);}
      else await env.DB.prepare("INSERT INTO social_posts (id,author_id,title,body,image_id,visibility,status,created_at,updated_at,follow_notice_claim) VALUES (?,?,?,?,?,?,?,?,?,'')").bind(id,viewer,title,body,imageId,visibility,status,now,now).run();
      if(status==='published' && await recordFollowPublication('blog',id,viewer).catch(()=>false)){
        const item={id,title,industryTags:[]};
        await Promise.allSettled([sendMatchingPushNotifications(viewer,item,'blog'),sendMatchingMobileNotifications(viewer,item,'blog')]);
      }
      return {post:await postShape(viewer,await required(viewer,id))};
    }
    case 'follow':{
      const author=asText(input.authorId,150,true),following=bool(input.following);
      if(author===viewer)throw new SocialError('自分はフォローできません。');
      if(following){if(!await env.DB.prepare(`SELECT 1 FROM members m WHERE m.id=?2 AND ${active('m')} AND ${notBlocked('m.id')}`).bind(viewer,author).first())throw new SocialError('会員が見つかりません。',404);await env.DB.prepare('INSERT OR IGNORE INTO social_follows VALUES (?,?)').bind(viewer,author).run();}
      else await env.DB.batch([env.DB.prepare('DELETE FROM social_follows WHERE follower_id=? AND author_id=?').bind(viewer,author),env.DB.prepare('DELETE FROM follow_notices WHERE member_id=? AND author_id=?').bind(viewer,author)]);break;
    }
    case 'like':case 'react':{
      const id=idOf(input.id);await published(viewer,id);
      const emoji=input.action==='like'?'❤️':emojiValue(input.emoji),on=bool(input.action==='like'?input.liked:input.reacted);
      if(on){const n=await env.DB.prepare('SELECT COUNT(*) AS n FROM social_reactions WHERE post_id=? AND member_id=?').bind(id,viewer).first<{n:number}>();if((n?.n??0)>=30&&!await env.DB.prepare('SELECT 1 FROM social_reactions WHERE post_id=? AND member_id=? AND emoji=?').bind(id,viewer,emoji).first())throw new SocialError('スタンプは30種類までです。');await env.DB.prepare('INSERT OR IGNORE INTO social_reactions VALUES (?,?,?)').bind(id,viewer,emoji).run();}
      else await env.DB.prepare('DELETE FROM social_reactions WHERE post_id=? AND member_id=? AND emoji=?').bind(id,viewer,emoji).run();break;
    }
    case 'comment':{const id=idOf(input.id);await published(viewer,id);const body=asText(input.body,1500,true);checkContent(body);await env.DB.prepare('INSERT INTO social_comments (id,post_id,author_id,body,created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),id,viewer,body,now).run();break;}
    case 'delete': {const id=idOf(input.id);const r=await env.DB.prepare("UPDATE social_posts SET status='deleted',updated_at=? WHERE id=? AND author_id=? AND status IN ('draft','published')").bind(now,id,viewer).run();if(!r.meta.changes)throw new SocialError('削除できません。',404);break;}
    case 'deleteComment': {const id=idOf(input.commentId);const r=await env.DB.prepare('UPDATE social_comments SET hidden=1 WHERE id=? AND (author_id=? OR post_id IN (SELECT id FROM social_posts WHERE author_id=?))').bind(id,viewer,viewer).run();if(!r.meta.changes)throw new SocialError('コメントを削除できません。',404);break;}
    case 'report':{const id=idOf(input.id);await published(viewer,id);const commentId=input.commentId?idOf(input.commentId):'';if(commentId&&!await env.DB.prepare('SELECT 1 FROM social_comments WHERE id=? AND post_id=? AND hidden=0').bind(commentId,id).first())throw new SocialError('コメントが見つかりません。',404);const reason=asText(input.reason,100,true),details=asText(input.details,1000);await env.DB.prepare("INSERT OR IGNORE INTO social_reports (id,post_id,comment_id,reporter_id,reason,details,created_at) VALUES (?,?,?,?,?,?,?)").bind(crypto.randomUUID(),id,commentId,viewer,reason,details,now).run();break;}
    default:throw new SocialError('操作を確認してください。');
  }
  return {ok:true};
}

export async function uploadSocialImage(viewer:string,file:File){
  await ensureDatabase();
  if(file.size<1||file.size>6*1024*1024)throw new SocialError('画像は6MB以下にしてください。');
  const buffer=await file.arrayBuffer(), b=new Uint8Array(buffer);
  const mime=b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10?'image/png':String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'?'image/webp':'';
  if(!mime||file.type&&mime!==file.type)throw new SocialError('JPEG・PNG・WebPの画像を選択してください。');
  const id=crypto.randomUUID();await env.AVATARS.put('social-images/'+id,buffer,{httpMetadata:{contentType:mime}});
  try{await env.DB.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(id,viewer,mime,new Date().toISOString()).run();}catch(e){await env.AVATARS.delete('social-images/'+id);throw e;}
  return {url:imagePath(id)};
}
async function authorizedSocialImage(viewer:string|null,id:string){
  if(!uuid.test(id))return null;await ensureDatabase();
  return env.DB.prepare(`SELECT i.mime FROM social_images i JOIN members o ON o.id=i.owner_id WHERE i.id=?2 AND ${active('o')} AND (i.owner_id=?1 OR EXISTS (SELECT 1 FROM social_posts p JOIN members m ON m.id=p.author_id WHERE p.image_id=i.id AND p.status='published' AND ${active('m')} AND (p.visibility='public' OR (?1<>'' AND ${notBlocked('p.author_id')}))) OR (?1<>'' AND EXISTS (SELECT 1 FROM social_features f WHERE f.image_id=i.id AND f.enabled=1 AND ${notBlocked('i.owner_id')})))`).bind(viewer||'',id).first<{mime:string}>();
}
export async function socialImage(viewer:string|null,id:string){
  const image=await authorizedSocialImage(viewer,id);
  if(!image)return null;const file=await env.AVATARS.get('social-images/'+id);return file?{file,mime:image.mime}:null;
}
// OGPはログインしていない外部の閲覧者向け。画像本体と同じ認可条件を先に通す。
export async function publicSocialImageInfo(id:string){
  const image=await authorizedSocialImage(null,id);if(!image)return null;
  const file=await env.AVATARS.get('social-images/'+id,{range:{offset:0,length:SOCIAL_IMAGE_HEADER_LIMIT}});
  if(!file)return null;
  const info=socialImageHeader(new Uint8Array(await file.arrayBuffer()));
  return info?.mime===image.mime?info:null;
}
type FeatureRow={id:string;title:string;subtitle:string;imageId:string;postIds:string;enabled:number;sortOrder:number;category:string;body:string;memberIds:string;publishedAt:string};
const featureBase="SELECT id,title,subtitle,COALESCE(image_id,'') AS imageId,post_ids AS postIds,enabled,sort_order AS sortOrder,category,body,member_ids AS memberIds,published_at AS publishedAt FROM social_features";
function featureShape(f:FeatureRow,saved=false){return {id:f.id,title:f.title,subtitle:f.subtitle,imageUrl:imagePath(f.imageId),category:f.category,body:f.body,publishedAt:f.publishedAt,saved};}
function parseIds(s:string):string[]{try{const x=JSON.parse(s);return Array.isArray(x)?x.filter(v=>typeof v==='string'&&uuid.test(v)):[];}catch{return [];}}
function parseMemberIds(s:string):string[]{try{const x=JSON.parse(s);return Array.isArray(x)?x.filter(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)).slice(0,40):[];}catch{return [];}}
export async function socialFeatures(viewer:string,id:string|null,stamps=0){
  await ensureDatabase();
  const saves=(await env.DB.prepare('SELECT feature_id AS id FROM social_feature_saves WHERE member_id=?').bind(viewer).all<{id:string}>()).results;const saved=new Set(saves.map(x=>x.id));
  if(!id){const features=(await env.DB.prepare(featureBase+' WHERE enabled=1 ORDER BY sort_order,id LIMIT 30').all<FeatureRow>()).results;return {features:features.map(f=>featureShape(f,saved.has(f.id)))};}
  const row=await env.DB.prepare(featureBase+' WHERE id=? AND enabled=1').bind(id).first<FeatureRow>();if(!row)throw new SocialError('特集が見つかりません。',404);
  const ids=parseIds(row.postIds);
  const rows=ids.length?(await env.DB.prepare(`${base} WHERE p.status='published' AND ${visible} AND p.id IN (${ids.map((_,i)=>'?'+(i+2)).join(',')})`).bind(viewer,...ids).all<Row>()).results:[];
  const indexed=new Map(rows.map(p=>[p.id,p]));const posts=ids.map(id=>indexed.get(id)).filter((p):p is Row=>!!p);
  const memberIds=parseMemberIds(row.memberIds);
  const members=memberIds.length?(await env.DB.prepare(`SELECT m.id,m.display_name AS name,m.company,m.company_pr AS summary,m.avatar_key AS avatarKey,m.avatar_version AS avatarVersion FROM members m WHERE ${active('m')} AND ${notBlocked('m.id')} AND m.id IN (${memberIds.map((_,i)=>'?'+(i+2)).join(',')})`).bind(viewer,...memberIds).all<{id:string;name:string;company:string;summary:string;avatarKey:string;avatarVersion:number}>()).results:[];
  const memberMap=new Map(members.map(m=>[m.id,{id:m.id,name:m.name,company:m.company,summary:m.summary.slice(0,180),avatarUrl:m.avatarKey?'/api/avatar/'+encodeURIComponent(m.id)+'?v='+m.avatarVersion:''}]));
  return {feature:{...featureShape(row,saved.has(row.id)),bodyImages:await featureImages(viewer,row.id)},posts:await postShapes(viewer,posts,stamps),members:memberIds.flatMap(id=>memberMap.has(id)?[memberMap.get(id)!]:[])};
}
export async function saveSocialFeature(viewer:string,id:string,saved:boolean){
  await ensureDatabase();if(!await env.DB.prepare('SELECT 1 FROM social_features WHERE id=? AND enabled=1').bind(id).first())throw new SocialError('特集が見つかりません。',404);
  if(saved)await env.DB.prepare('INSERT OR IGNORE INTO social_feature_saves VALUES(?,?)').bind(viewer,id).run();else await env.DB.prepare('DELETE FROM social_feature_saves WHERE member_id=? AND feature_id=?').bind(viewer,id).run();
  return {ok:true,saved};
}
export async function publicSocialPost(id:string){
  if(!uuid.test(id))return null;await ensureDatabase();
  return env.DB.prepare(`SELECT p.id,m.display_name AS authorName,m.company,p.title,p.body,COALESCE(p.image_id,'') AS imageId,p.created_at AS createdAt FROM social_posts p JOIN members m ON m.id=p.author_id WHERE p.id=? AND p.status='published' AND p.visibility='public' AND ${active('m')}`).bind(id).first<{id:string;authorName:string;company:string;title:string;body:string;imageId:string;createdAt:string}>();
}
export async function adminSocial(){
  await ensureDatabase();
  const [features,posts,reports,members,images,requests]=await Promise.all([
    env.DB.prepare(featureBase+' ORDER BY sort_order,id').all<FeatureRow>(),
    env.DB.prepare("SELECT p.id,p.title,m.display_name AS authorName FROM social_posts p JOIN members m ON m.id=p.author_id WHERE p.status='published' ORDER BY p.created_at DESC LIMIT 200").all<{id:string;title:string;authorName:string}>(),
    env.DB.prepare("SELECT r.id,r.post_id AS postId,r.comment_id AS commentId,r.reason,r.details,r.status,r.created_at AS createdAt,p.title,p.body,c.body AS commentBody FROM social_reports r JOIN social_posts p ON p.id=r.post_id LEFT JOIN social_comments c ON c.id=r.comment_id ORDER BY CASE WHEN r.status='new' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200").all<{id:string;postId:string;commentId:string;reason:string;details:string;status:string;createdAt:string;title:string;body:string;commentBody:string|null}>(),env.DB.prepare(`SELECT id,display_name AS name,company FROM members m WHERE ${active('m')} ORDER BY display_name LIMIT 1000`).all<{id:string;name:string;company:string}>(),adminFeatureImages(),adminFeatureRequests()]);
  return {features:features.results.map(f=>({...featureShape(f),enabled:!!f.enabled,sortOrder:f.sortOrder,postIds:parseIds(f.postIds),memberIds:parseMemberIds(f.memberIds),bodyImages:images.get(f.id)??[]})),posts:posts.results,reports:reports.results,members:members.results,requests};
}
export async function adminSocialAction(viewer:string,input:Record<string,unknown>){
  await ensureDatabase();
  if(input.action==='feature'){
    const id=input.id?idOf(input.id):crypto.randomUUID(),title=asText(input.title,100,true),subtitle=asText(input.subtitle,200),enabled=bool(input.enabled);
    if(!Array.isArray(input.postIds)||input.postIds.length>50)throw new SocialError('記事を50件まで選択してください。');
    const postIds=[...new Set(input.postIds.map(idOf))];if(postIds.length){const matched=await env.DB.prepare(`SELECT count(*) AS n FROM social_posts WHERE status='published' AND id IN (${postIds.map(()=>'?').join(',')})`).bind(...postIds).first<{n:number}>();if(matched?.n!==postIds.length)throw new SocialError('公開記事を選択してください。');}
    let imageId:string|null=null;
    if(input.imageUrl){imageId=idOf(asText(input.imageUrl,200).replace(/^\/api\/social\/image\//,''));if(!await env.DB.prepare('SELECT 1 FROM social_images WHERE id=? AND owner_id=?').bind(imageId,viewer).first())throw new SocialError('運営が登録した画像を選択してください。');}
    const sort=Number(input.sortOrder)||0,category=asText(input.category,60),body=asText(input.body,5000);checkContent(category+' '+body);
    const memberIds=Array.isArray(input.memberIds)?[...new Set(input.memberIds.map(v=>asText(v,160,true)))]:[];
    if(memberIds.length>40||memberIds.some(v=>!/^[A-Za-z0-9_-]{1,160}$/.test(v)))throw new SocialError('紹介会員をご確認ください。');
    if(memberIds.length){const found=await env.DB.prepare(`SELECT COUNT(*) AS n FROM members m WHERE ${active('m')} AND m.id IN (${memberIds.map(()=>'?').join(',')})`).bind(...memberIds).first<{n:number}>();if(found?.n!==memberIds.length)throw new SocialError('公開可能な会員を選択してください。');}

    let imageStatements:D1PreparedStatement[];try{imageStatements=await prepareFeatureImages(viewer,id,body,input.bodyImages);}catch(e){if(e instanceof FeatureImageError)throw new SocialError(e.message);throw e;}
    const featureWrite=env.DB.prepare("INSERT INTO social_features (id,title,subtitle,image_id,post_ids,enabled,sort_order,category,body,member_ids,published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,subtitle=excluded.subtitle,image_id=excluded.image_id,post_ids=excluded.post_ids,enabled=excluded.enabled,sort_order=excluded.sort_order,category=excluded.category,body=excluded.body,member_ids=excluded.member_ids,published_at=CASE WHEN social_features.published_at='' THEN excluded.published_at ELSE social_features.published_at END").bind(id,title,subtitle,imageId,JSON.stringify(postIds),enabled?1:0,Math.max(-10000,Math.min(10000,Math.trunc(sort))),category,body,JSON.stringify(memberIds),enabled?new Date().toISOString():'');
    await env.DB.batch([featureWrite,...imageStatements]);
  }else if(input.action==='resolve'){
    const id=idOf(input.id),hide=bool(input.hide);const report=await env.DB.prepare("SELECT post_id AS postId,comment_id AS commentId FROM social_reports WHERE id=? AND status='new'").bind(id).first<{postId:string;commentId:string}>();if(!report)throw new SocialError('報告が見つかりません。',404);
    const statements=[env.DB.prepare("UPDATE social_reports SET status=? WHERE id=?").bind(hide?'hidden':'resolved',id)];
    if(hide)statements.push(report.commentId?env.DB.prepare('UPDATE social_comments SET hidden=1 WHERE id=? AND post_id=?').bind(report.commentId,report.postId):env.DB.prepare("UPDATE social_posts SET status='hidden',updated_at=? WHERE id=? AND status='published'").bind(new Date().toISOString(),report.postId));
    await env.DB.batch(statements);
  }else throw new SocialError('操作を確認してください。');
  return {ok:true};
}
