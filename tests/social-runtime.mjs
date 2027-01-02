// Integration against a fresh local D1/R2 and actual Worker bundle. No external service calls.
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { images } from './social-image-info-fixtures.mjs';
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'social-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',ADMIN_EMAILS:'admin@example.test'},outboundService:async()=>new Response('external network blocked',{status:403})});
let checks=0;
const ok=(condition,message)=>{assert.ok(condition,message);checks++;};
try{
 const worker=await mf.getWorker(),db=await mf.getD1Database('DB'),base=(await mf.ready).origin;
 const token=who=>'fixture-'+who+'-0123456789012345678901234567890123456789';
 const get=(path,who)=>worker.fetch(base+path,{redirect:'manual',headers:who?{authorization:'Bearer '+token(who)}:{}});
 const post=(path,who,data)=>worker.fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+token(who),'content-type':'application/json'},body:JSON.stringify(data)});
 const act=(who,data)=>post('/api/social/posts',who,data);
 const data=async(res,expected=200)=>{const body=await res.json();assert.equal(res.status,expected,JSON.stringify(body));return body};
 await get('/api/social/posts','invalid');
 const now=new Date().toISOString();
 for(const who of ['owner','reader','third','admin','inactive']){
  await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,created_at,terms_agreed_at) VALUES(?,?,?,?,?,?,?)').bind(who,who+'@example.test','Fixture '+who,'Example Inc.',who==='inactive'?'canceled':'active',now,now).run();
  const hash=createHash('sha256').update(token(who)+':fixture-pepper').digest('hex');
  await db.prepare('INSERT INTO mobile_sessions(token_hash,member_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)').bind(hash,who,now,new Date(Date.now()+86400000).toISOString(),now).run();
 }
 ok((await get('/api/social/posts')).status===401,'auth');
 ok((await worker.fetch(base+'/api/social/posts',{method:'POST',headers:{cookie:'member_session='+token('owner'),origin:'https://unrelated.example','content-type':'application/json'},body:'{}'})).status===403,'cross-site cookie write rejected');
 ok((await get('/api/social/posts','inactive')).status===403,'active only');
 const draft=(await data(await act('owner',{action:'save',title:'Draft',body:'Private',status:'draft',visibility:'members'}))).post;
 ok((await get('/api/social/posts?id='+draft.id,'reader')).status===404,'draft hidden');
 ok((await get('/articles/'+draft.id)).status===404,'draft public hidden');
 ok((await data(await get('/api/social/posts?scope=mine','owner'))).posts.length===1,'mine drafts');
 const imageBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/mcAAAAASUVORK5CYII=','base64');
 const boundary='fixture4657973256';const form=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'),imageBytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
 const upload=await worker.fetch(base+'/api/social/image',{method:'POST',headers:{authorization:'Bearer '+token('owner'),'content-type':'multipart/form-data; boundary='+boundary},body:form});
 const {url}=await data(upload,201);
 ok((await get(url)).status===404,'private image no auth');
 ok((await get(url,'reader')).status===404,'unattached image hidden');
 const p=(await data(await act('owner',{action:'save',id:draft.id,title:'Lunch',body:'Team activity',status:'published',visibility:'members',imageUrl:url}))).post;
 ok((await get(url,'reader')).status===200,'member published image visible');
 const memberArticle=await get('/articles/'+p.id);ok(memberArticle.status===404,'member article hidden');const memberHtml=await memberArticle.text();ok(!memberHtml.includes('Team activity')&&!memberHtml.includes('Lunch')&&!memberHtml.includes(url),'anonymous HTML and preview metadata contain no member title, body or image');
 const memberJson=await get('/api/social/posts?id='+p.id);ok(memberJson.status===401&&!((await memberJson.text()).includes('Team activity')),'anonymous JSON contains no member article');
 ok((await get(url)).status===404,'member image private');
 ok((await act('reader',{action:'save',id:p.id,title:'Hack',body:'no',status:'published',visibility:'public'})).status===404,'owner edit only');
 ok((await act('reader',{action:'save',title:'Theft',body:'no',status:'published',visibility:'public',imageUrl:url})).status===400,'image ownership');
 const p2=(await data(await act('owner',{action:'save',title:'Share',body:'public article',status:'published',visibility:'public',imageUrl:url}))).post;
 const article=await get('/articles/'+p2.id);ok(article.status===200,'public article');const articleHtml=await article.text();ok(articleHtml.includes('public article')&&!articleHtml.includes('owner@example.test')&&!articleHtml.includes('Private'),'public body without member-private data');
 ok((await get(url)).status===200,'public image');
 ok(/property="og:title"/.test(articleHtml)&&articleHtml.includes('public article')&&articleHtml.includes(url),'public article preview metadata includes intentional public content');
 const og=(html,key)=>[...html.matchAll(/<meta[^>]+>/g)].filter(m=>m[0].includes('property="'+key+'"')).map(m=>m[0].match(/content="([^"]*)"/)?.[1]);
 ok(og(articleHtml,'og:image:width')[0]==='1'&&og(articleHtml,'og:image:height')[0]==='1'&&og(articleHtml,'og:image:type')[0]==='image/png','public PNG actual dimensions and MIME');
 ok(og(articleHtml,'og:image:secure_url')[0]==='https://tasuki.club'+url,'HTTPS image URL');
 ok(og(memberHtml,'og:image').every(src=>!src.includes(url))&&og(memberHtml,'og:image:secure_url').length===0,'member article no article-specific image metadata');
 const head=articleHtml.split('</head>')[0];ok(head.includes('property="og:image:secure_url"'),'secure URL emitted in HTML head');
 for (const ua of ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)','Facebot','meta-externalagent/1.1','meta-externalfetcher/1.1']) {
 const fb=await worker.fetch(base+'/articles/'+p2.id,{headers:{'user-agent':ua},redirect:'manual'});ok(fb.status===200,'crawler gets public article');
 const crawlerHtml=await fb.text(), crawlerHead=crawlerHtml.split('</head>')[0];
 console.log('crawler OG tags in head',ua.split(' ')[0],['og:image','og:image:width','og:image:height','og:image:type','og:image:secure_url'].map(key=>[key,og(crawlerHead,key)]));
 ok(og(crawlerHead,'og:image')[0]==='https://tasuki.club'+url&&og(crawlerHead,'og:image:width')[0]==='1'&&og(crawlerHead,'og:image:height')[0]==='1'&&og(crawlerHead,'og:image:type')[0]==='image/png'&&og(crawlerHead,'og:image:secure_url')[0]==='https://tasuki.club'+url,'Facebook crawler receives full OG in head');
 console.log('base/secure offsets',crawlerHead.indexOf('property="og:image"'),crawlerHead.indexOf('property="og:image:secure_url"'));
 const locked=await worker.fetch(base+'/articles/'+p.id,{headers:{'user-agent':ua},redirect:'manual'});ok(locked.status===404&&!((await locked.text()).includes(url)),'crawler cannot get member article even when the same image is otherwise public');
 }




 ok((await act('reader',{action:'react',id:p.id,emoji:'not an emoji',reacted:true})).status===400,'invalid reaction rejected');
 await data(await act('reader',{action:'react',id:p.id,emoji:'😊',reacted:true}));
 await data(await act('reader',{action:'react',id:p.id,emoji:'😊',reacted:true}));
 await data(await act('reader',{action:'react',id:p.id,emoji:'👏',reacted:true}));
 await data(await act('reader',{action:'comment',id:p.id,body:'Great!'}));
 let detail=await data(await get('/api/social/posts?id='+p.id,'reader'));
 ok(detail.post.reactions.length===2&&detail.post.reactions.every(r=>r.count===1&&r.reacted),'multiple idempotent emoji');
 ok(detail.comments.length===1&&detail.post.commentCount===1,'comment count');
 ok(detail.post.latestComment?.body==='Great!'&&detail.post.latestComment.authorName===detail.comments[0].authorName&&!('avatarKey' in detail.post.latestComment),'latest real preview, no avatar key');
 ok((await data(await get('/api/social/posts?scope=all','reader'))).posts.find(x=>x.id===p.id).latestComment?.id===detail.comments[0].id,'batched feed preview');
 const c=detail.comments[0];
 await data(await act('third',{action:'comment',id:p.id,body:'Blocked preview fixture'}));
 await db.prepare('INSERT INTO member_blocks VALUES (?,?,?)').bind('reader','third',now).run();
 const filtered=await data(await get('/api/social/posts?id='+p.id,'reader'));
 ok(filtered.comments.length===1&&filtered.post.latestComment?.id===c.id&&filtered.post.commentCount===1,'blocked commenter excluded from latest preview and count');
 await db.prepare('DELETE FROM member_blocks WHERE blocker_id=? AND blocked_id=?').bind('reader','third').run();
 const thirdComment=(await data(await get('/api/social/posts?id='+p.id,'third'))).comments.find(x=>x.authorId==='third');
 await data(await act('third',{action:'deleteComment',commentId:thirdComment.id}));
 ok((await data(await get('/api/social/posts?id='+p.id,'reader'))).post.latestComment?.id===c.id,'deleted latest preview does not leak');

 await data(await act('reader',{action:'react',id:p.id,emoji:'😊',reacted:false}));
 ok((await data(await get('/api/social/posts?id='+p.id,'reader'))).post.reactions.length===1,'remove stamp');
 await data(await act('reader',{action:'follow',authorId:'owner',following:true}));
 ok((await data(await get('/api/social/posts?scope=following','reader'))).posts.length===2,'following feed');
 ok((await data(await get('/api/social/posts?scope=author&authorId=owner','reader'))).following,'author following');
 const popular=await data(await get('/api/social/posts?scope=popular&limit=1','reader'));
 ok(popular.posts[0].id===p.id&&popular.nextCursor,'popular order');
 ok((await data(await get('/api/social/posts?scope=popular&limit=1&cursor='+encodeURIComponent(popular.nextCursor),'reader'))).posts[0].id===p2.id,'popular cursor');
 ok((await data(await get('/api/social/posts?scope=all&q=Lunch','reader'))).posts.length===1,'search');
 ok((await get('/api/social/admin','reader')).status===404,'admin gate');
 await data(await act('third',{action:'report',id:p.id,commentId:c.id,reason:'inappropriate'}));
 const admin=await data(await get('/api/social/admin','admin'));
 ok(admin.reports.length===1,'report queue');
 await data(await post('/api/social/admin','admin',{action:'resolve',id:admin.reports[0].id,hide:true}));
 {const hidden=await data(await get('/api/social/posts?id='+p.id,'reader'));ok(hidden.comments.length===0&&hidden.post.latestComment===null&&hidden.post.commentCount===0,'admin hides comment and preview');}
 await data(await post('/api/social/admin','admin',{action:'feature',title:'Food',subtitle:'Featured',enabled:true,sortOrder:0,postIds:[p.id,p2.id]}));
 const features=await data(await get('/api/social/features','reader'));
 ok(features.features.length===1,'feature list');
 ok((await data(await get('/api/social/features?id='+features.features[0].id,'reader'))).posts.length===2,'feature detail');
 await db.prepare('INSERT INTO member_blocks VALUES (?,?,?)').bind('owner','reader',now).run();
 ok((await get('/api/social/posts?id='+p.id,'reader')).status===404,'block hides post');
 ok((await act('reader',{action:'comment',id:p.id,body:'cannot comment after block'})).status===404,'block prevents comments');
 ok((await act('reader',{action:'react',id:p.id,emoji:'❤️',reacted:true})).status===404,'block prevents reactions');
 ok((await data(await get('/api/social/features?id='+features.features[0].id,'reader'))).posts.length===0,'feature honors block');
 await data(await act('owner',{action:'save',id:p2.id,title:'Share',body:'now members',status:'published',visibility:'members',imageUrl:url}));
 const revokedArticle=await get('/articles/'+p2.id);ok(revokedArticle.status===404,'share revoked');const revokedHtml=await revokedArticle.text();ok(!revokedHtml.includes('now members')&&!revokedHtml.includes('public article')&&!revokedHtml.includes(url),'revoked HTML and preview metadata do not expose public or new member content');
 const revokedJson=await get('/api/social/posts?id='+p2.id);ok(revokedJson.status===401&&!((await revokedJson.text()).includes('now members')),'revoked JSON is private');
 ok((await get(url)).status===404,'public image revoked');
 await data(await act('owner',{action:'delete',id:p.id}));
 ok((await get('/api/social/posts?id='+p.id,'owner')).status===404,'delete hides post');
 // 実ファイルをR2に置き、匿名の公開記事で全画像形式の寸法を照合する。
 const bucket=await mf.getR2Bucket('AVATARS');
 for (const [index,fixture] of images.entries()) {
  const imageId='77777777-7777-4777-8777-'+String(index).padStart(12,'0');
  await bucket.put('social-images/'+imageId,fixture.bytes,{httpMetadata:{contentType:fixture.mime}});
  await db.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(imageId,'owner',fixture.mime,now).run();
  const imagePost=(await data(await act('owner',{action:'save',title:'Fixture '+fixture.name,body:'Fixture',visibility:'public',status:'published',imageUrl:'/api/social/image/'+imageId}))).post;
  const html=(await get('/articles/'+imagePost.id));ok(html.status===200,'public fixture '+fixture.name);const page=await html.text();
  ok(og(page,'og:image:width')[0]==='40'&&og(page,'og:image:height')[0]==='30'&&og(page,'og:image:type')[0]===fixture.mime,'real image '+fixture.name);
  ok(og(page,'og:image:secure_url')[0]==='https://tasuki.club/api/social/image/'+imageId,'secure image '+fixture.name);
  await data(await act('owner',{action:'delete',id:imagePost.id}));
  const deleted=await get('/articles/'+imagePost.id);ok(deleted.status===404&&!((await deleted.text()).includes(imageId))&&(await get('/api/social/image/'+imageId)).status===404,'deleted image and article private');
 }
 // 欠損・破損・不一致の画像には実寸や誤った形式を補わない。
 const cases=[{suffix:'111',bytes:Buffer.from([255,216,255,0xe0,255,255]),mime:'image/jpeg',expect:'image/jpeg'},{suffix:'112',bytes:images[0].bytes,mime:'image/jpeg'},{suffix:'113',mime:'image/png'}];
 for(const c of cases){
  const imageId='77777777-7777-4777-8777-000000000'+c.suffix;
  if(c.bytes)await bucket.put('social-images/'+imageId,c.bytes,{httpMetadata:{contentType:c.mime}});
  await db.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(imageId,'owner',c.mime,now).run();
  const pp=(await data(await act('owner',{action:'save',title:'Malformed fixture',body:'Fixture',visibility:'public',status:'published',imageUrl:'/api/social/image/'+imageId}))).post;
  const response=await get('/articles/'+pp.id);ok(response.status===200,'unavailable image does not break article');
  const body=await response.text();ok(og(body,'og:image:width').length===0&&og(body,'og:image:height').length===0,'no invented image dimensions');
  ok(c.expect?og(body,'og:image:type')[0]===c.expect:og(body,'og:image:type').length===0,'only verified MIME');
  ok(c.expect?og(body,'og:image:secure_url').length===1:og(body,'og:image:secure_url').length===0,'no inaccessible or mismatched image OG');
  await data(await act('owner',{action:'delete',id:pp.id}));
 }
 console.log('PASS social integration:',checks,'checks');
}finally{await mf.dispose();}
