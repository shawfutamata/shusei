// Run after npm run build. Exact generated Worker, local D1/R2 and only mocked OAuth.
// The free campaign should require zero payment or external outbound calls for ads.
import {Miniflare} from 'miniflare';
import {Response, FormData} from 'undici';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve('.'),basic='https://play.google.com/store/apps/details?id=jp.everycounts.memberhub',direct=basic+'&hl=ja&gl=JP',planned='iPhone（App Store）\nhttps://apps.apple.com/jp/app/id6846908794\nAndroid（Google Play）\n'+direct,exact=planned+'あ'.repeat(200-planned.length);
const outbound=[];
const mf=new Miniflare({
 modulesRoot:root+'/dist/server', modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),
 compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'], assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'ad-length-isolated'},r2Buckets:['AVATARS'],
 bindings:{AUTH_CODE_PEPPER:'fixture-pepper',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},
 outboundService:async req=>{outbound.push(new URL(req.url).hostname);if(new URL(req.url).hostname==='oauth2.googleapis.com')return Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-ad-owner@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'});return new Response('denied by test fixture',{status:403})}
});
try{
 const worker=await mf.getWorker(),db=await mf.getD1Database('DB'),base=(await mf.ready).origin;
 const f=(path,options={})=>worker.fetch(base+path,{redirect:'manual',...options});
 await f('/api/mobile/auth/request-code',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({email:'invalid'})});
 const date=new Date().toISOString().slice(0,10),now=new Date().toISOString();
 await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,created_at,terms_agreed_at) VALUES(?,?,?,?,?,?,?)').bind('owner','fixture-ad-owner@example.test','fixture','fixture','active',now,now).run();
 // Existing ad content must not be rewritten by changing the validation bound.
 const old='旧'.repeat(60);
 await db.prepare(`INSERT INTO ad_slots (id,member_id,month,start_date,end_date,status,created_at,placement,industry,title,description,link_url) VALUES ('old-60','owner',?,?,?,'active',?,'banner','','旧広告',?,?)`).bind(date.slice(0,7),date,date,now,old,direct).run();
 const original=await db.prepare('SELECT * FROM ad_slots WHERE id=?').bind('old-60').first();
 const start=await f('/api/auth/google/start'),state=new URL(start.headers.get('location')).searchParams.get('state'),jar=start.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 const cb=await f('/api/auth/google/callback?'+new URLSearchParams({state,code:'fake'}),{headers:{cookie:jar}}),cookie=cb.headers.get('set-cookie').match(/member_session=[^;]+/)[0],bearer='Bearer '+cookie.slice('member_session='.length);
 const auth=mobile=>mobile?{authorization:bearer}:{cookie};
 let calls=0;
 for(const mobile of [false,true]){const r=await f('/api/ads',{headers:auth(mobile)});assert.equal(r.status,200,await r.clone().text());let x=await r.json();assert.equal(x.descriptionMax,200);assert.equal(x.titleMax,30);calls++}
 function form(title,description){let x=new FormData();x.set('title',title);x.set('description',description);x.set('linkUrl',direct);x.set('placement','banner');x.set('startDate',date);x.set('days','2');return x}
 const request=(path,title,desc,mobile)=>f(path,{method:'POST',headers:{origin:base,...auth(mobile)},body:form(title,desc)});
 const titles=['基本URL','完全URL','200文字'];
 for(const [i,desc] of [basic,direct,exact].entries()){
   const res=await request('/api/ads/checkout',titles[i],desc,i!==0);assert.equal(res.status,200,await res.clone().text());const payload=await res.json();assert.equal(payload.free,true);calls++;
   const row=await db.prepare('SELECT * FROM ad_slots WHERE title=?').bind(titles[i]).first();assert.ok(row);assert.equal(row.description,desc);assert.equal(row.link_url,direct);assert.equal(row.amount_yen,0);assert.equal(row.status,'active');
 }
 const row=await db.prepare('SELECT * FROM ad_slots WHERE title=?').bind(titles[0]).first();
 const rejection=await request('/api/ads/checkout','201文字',exact+'あ',true);assert.equal(rejection.status,400);assert.equal((await rejection.json()).error,'説明文は200文字までです。');calls++;
 assert.equal(await db.prepare('SELECT id FROM ad_slots WHERE title=?').bind('201文字').first(),null);
 const edit=await request('/api/ads/'+row.id,'変更タイトル',planned,true);assert.equal(edit.status,200,await edit.clone().text());calls++;
 const edit200=await request('/api/ads/'+row.id,'題'.repeat(30),exact,false);assert.equal(edit200.status,200,await edit200.clone().text());calls++;
 const beforeInvalid=await db.prepare('SELECT * FROM ad_slots WHERE id=?').bind(row.id).first();
 for(const [title,desc] of [['変更不可',exact+'あ'],['題'.repeat(31),exact]]){const r=await request('/api/ads/'+row.id,title,desc,true);assert.equal(r.status,400);calls++;}
 const afterInvalid=await db.prepare('SELECT * FROM ad_slots WHERE id=?').bind(row.id).first();assert.deepEqual(afterInvalid,beforeInvalid);
 assert.equal(afterInvalid.description,exact);assert.equal(afterInvalid.link_url,direct);assert.equal(afterInvalid.start_date,row.start_date);assert.equal(afterInvalid.end_date,row.end_date);
 const originalAfter=await db.prepare('SELECT * FROM ad_slots WHERE id=?').bind('old-60').first();assert.deepEqual(originalAfter,original);
 for(const mobile of [false,true]){
  const a=await f('/api/ads',{headers:auth(mobile)});assert.equal(a.status,200);const item=(await a.json()).slots.find(ad=>ad.id===row.id);assert.equal(item.description,exact);assert.equal(item.linkUrl,direct);
  const b=await f('/api/board',{headers:auth(mobile)});assert.equal(b.status,200);const live=(await b.json()).ads.find(ad=>ad.id===row.id);assert.ok(live);assert.equal(live.description,exact);assert.equal(live.linkUrl,direct);calls+=2;
 }
 assert.deepEqual(outbound,['oauth2.googleapis.com']);console.log('PASS isolated ad routes',calls,'boundary scenarios: both web and mobile create/read/edit; exact URLs and 200 chars intact; 201 rejected; legacy ad unchanged; no payment or real outbound');
}finally{await mf.dispose()}
