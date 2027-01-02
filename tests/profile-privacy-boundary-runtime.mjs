// 隔離D1の架空2名のみで、プロフィールの公開データ範囲と本人statsを確認する。
import {Miniflare} from 'miniflare';
import {Response} from 'undici';
import {readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'profile-privacy-synthetic'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper'},outboundService:async()=>new Response('blocked external',{status:403})});
try{
 const worker=await mf.getWorker(),db=await mf.getD1Database('DB'),base=(await mf.ready).origin,now=new Date().toISOString();
 const token=who=>'fixture-'+who+'-0123456789012345678901234567890123456789';
 const get=(path,who)=>worker.fetch(base+path,{redirect:'manual',headers:who?{authorization:'Bearer '+token(who)}:{}});
 await get('/api/board','invalid');
 const fixtures=[{id:'privacy-a',no:887771,points:776551,intro:66551,deal:55441,invite:1,invitedBy:''},{id:'privacy-b',no:887772,points:776552,intro:66552,deal:55442,invite:0,invitedBy:'privacy-a'}];
 for(const m of fixtures){
  await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,created_at,terms_agreed_at,member_no,points,intro_count,deal_count,invited_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(m.id,m.id+'@example.test','Fixture '+m.id,'Synthetic Company','active',now,now,m.no,m.points,m.intro,m.deal,m.invitedBy).run();
  await db.prepare('INSERT INTO mobile_sessions(token_hash,member_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)').bind(createHash('sha256').update(token(m.id)+':fixture-pepper').digest('hex'),m.id,now,new Date(Date.now()+86400000).toISOString(),now).run();
 }
 const getJSON=async(path,who)=>{const r=await get(path,who);assert.equal(r.status,200,path);return r.json();};
 for(const m of fixtures){
  const other=fixtures.find(x=>x.id!==m.id);
  const stats=(await getJSON('/api/board',m.id)).stats;
  assert.equal(stats.memberId,m.id);assert.equal(stats.memberNo,m.no);assert.equal(stats.inviteCount,m.invite);assert.equal(stats.introCount,m.intro);assert.equal(stats.dealCount,m.deal);
  const profile=await getJSON('/api/members/'+other.id,m.id);
  assert.equal(profile.id,other.id);
  for(const key of ['inviteCount','points','nextRankAt','memberNo','memberNumber','inviteCode','dealCount','receivedIntroCount','email','plan','contractedPlan','paid','adminPlan','bonusPlan','campaignPlan','annualRevenueBand','notifyIndustries','membershipPeriodEnd'])assert.ok(!(key in profile),key);
  for(const sentinel of [other.no,other.points,other.deal])assert.ok(!JSON.stringify(profile).includes(String(sentinel)));
  // rank/level/introCount は旧APIで全会員に返る。今回の候補でAPIを変更してはいない。
  assert.equal(profile.introCount,other.intro);
  assert.ok(typeof profile.level==='number'&&typeof profile.rank==='string');
  console.log('PASS viewer boundary',m.id,'own invitation count',stats.inviteCount,'other legacy fields',Object.keys(profile).filter(k=>['introCount','rank','level'].includes(k)).join(','));
  const ownProfile=await getJSON('/api/members/'+m.id,m.id);
  assert.ok(!('memberNo' in ownProfile)&&!('inviteCount' in ownProfile)); // 本人用の数値は /api/board から取得
 }
 const anon=await get('/api/members/privacy-a');assert.ok([401,403].includes(anon.status));
 const postId='11111111-1111-4111-8111-111111111111',membersId='22222222-2222-4222-8222-222222222222';
 await db.prepare("INSERT INTO social_posts(id,author_id,title,body,visibility,status,created_at,updated_at) VALUES(?,?,'Public synthetic','Public text','public','published',?,?),(?,?,'Member synthetic','Member text','members','published',?,?)").bind(postId,'privacy-a',now,now,membersId,'privacy-b',now,now).run();
 for(const viewer of [undefined,'privacy-a','privacy-b']){
  const r=await get('/articles/'+postId,viewer);assert.equal(r.status,200);const html=await r.text();
  for(const m of fixtures)for(const n of [m.no,m.points,m.deal,m.intro])assert.ok(!html.includes(String(n)));
  assert.ok(!html.includes('ステータスカード')&&!html.includes('招待 1人'));
 }
 assert.equal((await get('/articles/'+membersId)).status,404);
 console.log('PASS synthetic privacy boundary: article HTML no private or legacy rank fields; member article anonymous blocked.');
}finally{await mf.dispose();}
