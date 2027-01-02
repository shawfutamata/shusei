import { featureExternalSource } from '@/app/feature-external-sources';
import { externalFeatureImage } from './feature-external-proxy';
import { env } from 'cloudflare:workers';
import { objectionableContentMessage } from '@/app/request-policy';
import { bodyLines,safeArticleUrl,type FeatureBodyImage } from '@/app/feature-article';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const key=/^[A-Za-z0-9_-]{1,160}$/;
const active=(alias:string)=>`(${alias}.membership_status='active' OR (${alias}.membership_status='past_due' AND julianday(${alias}.membership_period_end)>julianday('now')))`;
const noBlock=(author:string)=>`NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=?1 AND b.blocked_id=${author}) OR (b.blocked_id=?1 AND b.blocker_id=${author}))`;
const sourceRequest=`r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')) AND r.image_version>0 AND r.image_count>fi.request_index`;
const joins=`FROM social_feature_images fi JOIN social_features f ON f.id=fi.feature_id LEFT JOIN social_images si ON si.id=fi.image_id LEFT JOIN members o ON o.id=si.owner_id LEFT JOIN requests r ON r.id=fi.request_id LEFT JOIN members a ON a.id=r.author_id`;
const visibility=`((si.id IS NOT NULL AND ${active('o')} AND ${noBlock('o.id')}) OR (r.id IS NOT NULL AND ${sourceRequest} AND ${active('a')} AND ${noBlock('a.id')}))`;
type Row={sortOrder:number;id:string;featureId:string;imageId:string|null;requestId:string|null;requestIndex:number;afterLine:number;caption:string;sourceUrl:string;mime:string|null;ownerId:string|null;requestVersion:number|null};
const select=`SELECT fi.sort_order AS sortOrder,fi.id,fi.feature_id AS featureId,fi.image_id AS imageId,fi.request_id AS requestId,fi.request_index AS requestIndex,fi.after_line AS afterLine,fi.caption,fi.source_url AS sourceUrl,si.mime,si.owner_id AS ownerId,r.image_version AS requestVersion ${joins}`;
const path=(feature:string,id:string)=>'/api/social/feature-image/'+encodeURIComponent(feature)+'/'+encodeURIComponent(id);
function shape(row:Row,admin=false):FeatureBodyImage {
 return {id:row.id,afterLine:row.afterLine,caption:row.caption,sourceUrl:safeArticleUrl(row.sourceUrl),kind:row.requestId?'request':'upload',imageUrl:path(row.featureId,row.id),...(admin&&row.imageId?{uploadId:row.imageId}:{}),...(row.requestId?{requestId:row.requestId,requestIndex:row.requestIndex}:{})};
}
type ExternalRow={id:string;featureId:string;sourceKey:string;afterLine:number;sortOrder:number;caption:string;approvedAt:string;approvedBy:string;withdrawnAt:string};
const externalSelect='SELECT x.id,x.feature_id AS featureId,x.source_key AS sourceKey,x.after_line AS afterLine,x.sort_order AS sortOrder,x.caption,x.approved_at AS approvedAt,x.approved_by AS approvedBy,x.withdrawn_at AS withdrawnAt FROM social_feature_external_images x JOIN social_features f ON f.id=x.feature_id';
function externalShape(row:ExternalRow,admin=false):FeatureBodyImage|null{
 const source=featureExternalSource(row.sourceKey);if(!source||!row.approvedAt||!row.approvedBy)return null;
 return {id:row.id,afterLine:row.afterLine,caption:row.caption,sourceUrl:source.sourceUrl,kind:'external',imageUrl:row.withdrawnAt?'':path(row.featureId,row.id),...(admin?{externalKey:source.key,externalApproved:!row.withdrawnAt,externalStored:true}:{})};
}
export async function featureImages(viewer:string,id:string){
 const [primary,external]=await Promise.all([env.DB.prepare(select+` WHERE f.id=?2 AND f.enabled=1 AND ${visibility}`).bind(viewer,id).all<Row>(),env.DB.prepare(externalSelect+' WHERE f.id=? AND f.enabled=1').bind(id).all<ExternalRow>()]);
 return [...primary.results.map(row=>({row,model:shape(row)})),...external.results.map(row=>({row,model:externalShape(row)}))].sort((a,b)=>a.row.sortOrder-b.row.sortOrder||a.row.id.localeCompare(b.row.id)).flatMap(x=>x.model?[x.model]:[]);
}
export async function adminFeatureImages(){
 const [primary,external]=await Promise.all([env.DB.prepare(select).all<Row>(),env.DB.prepare(externalSelect).all<ExternalRow>()]);
 const rows=[...primary.results.map(row=>({row,model:shape(row,true)})),...external.results.map(row=>({row,model:externalShape(row,true)}))].sort((a,b)=>a.row.sortOrder-b.row.sortOrder||a.row.id.localeCompare(b.row.id));
 const map=new Map<string,FeatureBodyImage[]>();for(const {row,model} of rows){if(!model)continue;const values=map.get(row.featureId)??[];values.push(model);map.set(row.featureId,values)}return map
}
export async function adminFeatureRequests(){return (await env.DB.prepare(`SELECT r.id,r.title,r.image_count AS imageCount,r.image_version AS imageVersion,m.company,m.display_name AS author FROM requests r JOIN members m ON m.id=r.author_id WHERE r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')) AND r.image_count>0 AND r.image_version>0 AND ${active('m')} ORDER BY r.created_at DESC LIMIT 200`).all<{id:string;title:string;imageCount:number;imageVersion:number;company:string;author:string}>()).results}
export async function featureImage(viewer:string,featureId:string,imageId:string,admin:boolean){
 if(!key.test(featureId)||!uuid.test(imageId))return null;
 const row=await env.DB.prepare(select+` WHERE f.id=?2 AND fi.id=?3 AND (f.enabled=1 OR ?4=1) AND ${visibility}`).bind(viewer,featureId,imageId,admin?1:0).first<Row>();
 if(!row){
  const external=await env.DB.prepare(externalSelect+' WHERE f.id=? AND x.id=? AND (f.enabled=1 OR ?=1)').bind(featureId,imageId,admin?1:0).first<ExternalRow>();
  return external?.approvedAt&&external.approvedBy&&!external.withdrawnAt?externalFeatureImage(external.sourceKey):null;
 }
 if(row.imageId){const file=await env.AVATARS.get('social-images/'+row.imageId);return file?{file,mime:row.mime||'image/jpeg'}:null}
 if(row.requestId){const {getRequestImage}=await import('./data');const file=await getRequestImage(row.requestId,'full',row.requestIndex);return file?{file,mime:file.httpMetadata?.contentType||'image/jpeg'}:null}
 return null;
}
export class FeatureImageError extends Error {code=400;}
function fail():never{throw new FeatureImageError('記事画像・画像の位置・出典をご確認ください。')}
export async function prepareFeatureImages(viewer:string,featureId:string,body:string,input:unknown):Promise<D1PreparedStatement[]>{
 if(input===undefined)return []; // 旧管理画面からの編集は既存挿入画像を保持
 if(!Array.isArray(input)||input.length>20)fail();
 const prior=(await env.DB.prepare(externalSelect+' WHERE f.id=?').bind(featureId).all<ExternalRow>()).results;
 const statements=[env.DB.prepare('DELETE FROM social_feature_images WHERE feature_id=?').bind(featureId),env.DB.prepare('DELETE FROM social_feature_external_images WHERE feature_id=?').bind(featureId)];
 const ids=new Set<string>();
 for(let n=0;n<input.length;n++){
  const it=input[n];if(!it||typeof it!=='object'||Array.isArray(it))fail();
  const x=it as Record<string,unknown>;const kind=x.kind;const id=typeof x.id==='string'&&uuid.test(x.id)?x.id:crypto.randomUUID();
  const position=Number(x.afterLine),caption=typeof x.caption==='string'?x.caption.trim():'',source=typeof x.sourceUrl==='string'?x.sourceUrl.trim():'';
  if(ids.has(id)||!Number.isInteger(position)||position<0||position>bodyLines(body).length||caption.length>300||!!objectionableContentMessage(caption)||source.length>1000||source&&!safeArticleUrl(source))fail();ids.add(id);
  if(kind==='external'){
   const approved=featureExternalSource(x.externalKey);
   if(!approved||typeof x.externalApproved!=='boolean'||safeArticleUrl(source)!==approved.sourceUrl)fail();
   const old=prior.find(r=>r.id===id&&r.sourceKey===approved.key);
   if(!x.externalApproved&&!old)fail(); // 未許諾画像を新規登録することはできない。
   if(old?.withdrawnAt&&x.externalApproved&&x.externalReapproved!==true)fail(); // 古い編集画面の保存でも掲載停止は解除しない。
   const newApproval=x.externalApproved&&(!old||!!old.withdrawnAt);
   const now=new Date().toISOString(),withdrawnAt=x.externalApproved?'':old?.withdrawnAt||now;
   statements.push(env.DB.prepare('INSERT INTO social_feature_external_images(id,feature_id,source_key,after_line,sort_order,caption,approved_at,approved_by,withdrawn_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,featureId,approved.key,position,n,caption,newApproval?now:old?.approvedAt||'',newApproval?viewer:old?.approvedBy||'',withdrawnAt));
   continue;
  }
  let uploadId:string|null=null,requestId:string|null=null,index=0;
  if(kind==='upload'){
   if(typeof x.uploadId!=='string'||!uuid.test(x.uploadId))fail();uploadId=x.uploadId;
   if(!await env.DB.prepare(`SELECT 1 FROM social_images si JOIN members o ON o.id=si.owner_id WHERE si.id=? AND ${active('o')} AND (si.owner_id=? OR EXISTS(SELECT 1 FROM social_feature_images fi WHERE fi.feature_id=? AND fi.image_id=si.id))`).bind(uploadId,viewer,featureId).first())fail();
  }else if(kind==='request'){
   if(typeof x.requestId!=='string'||!key.test(x.requestId))fail();requestId=x.requestId;index=Number(x.requestIndex);
   if(!Number.isInteger(index)||index<0||index>9||!await env.DB.prepare(`SELECT 1 FROM requests r JOIN members m ON m.id=r.author_id WHERE r.id=? AND r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')) AND r.image_version>0 AND r.image_count>? AND ${active('m')}`).bind(requestId,index).first())fail();
  }else fail();
  statements.push(env.DB.prepare('INSERT INTO social_feature_images (id,feature_id,image_id,request_id,request_index,after_line,sort_order,caption,source_url) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,featureId,uploadId,requestId,index,position,n,caption,safeArticleUrl(source)));
 }
 return statements;
}
