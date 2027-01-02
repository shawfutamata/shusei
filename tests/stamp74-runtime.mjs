// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from "node:crypto";
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'social-web-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},outboundService:async req=>new URL(req.url).hostname==='oauth2.googleapis.com'?Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-responsive@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'}):new Response('blocked by layout fixture',{status:403})});
let browser;
try {
  const worker=await mf.getWorker(),db=await mf.getD1Database('DB'),base=(await mf.ready).origin;
  const f=(path,options={})=>worker.fetch(base+path,{redirect:'manual',...options});
  await f('/api/mobile/auth/request-code',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({email:'invalid'})});
  const date=new Date().toISOString().slice(0,10),now=new Date().toISOString();
  const tags=['SNS運用','AI・DX支援','システム開発','動画制作','グラフィックデザイン','イベント企画・運営'];
  await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,created_at,terms_agreed_at,primary_industry,industries_json,notify_industries) VALUES(?,?,?,?,?,?,?,?,?,?)').bind('owner','fixture-responsive@example.test','テスト会員','架空株式会社','active',now,now,tags[0],JSON.stringify(tags),JSON.stringify(['開発','企画'])).run();
  const longUrl='https://example.test/'+ 'longpath'.repeat(20);
  await db.prepare('INSERT INTO members(id,email,display_name,company,membership_status,created_at,terms_agreed_at) VALUES(?,?,?,?,?,?,?)').bind('other','other-responsive@example.test','架空担当者','架空取引先','active',now,now).run();
  await db.prepare("INSERT INTO requests(id,author_id,category,title,description,budget_label,area,deadline,status,created_at) VALUES(?,?,'project',?,'架空の内容','','',?,'open',?)").bind('responsive-request','other','Web開発で一緒に働く人を探しています',new Date(Date.now()+7*86400000).toISOString().slice(0,10),now).run();
  await db.prepare("INSERT INTO direct_messages(id,pair_key,sender_id,recipient_id,body,created_at) VALUES('fixture-msg','other|owner','other','owner','架空のメッセージ 最新文',?)").bind(now).run();
  await db.prepare(`INSERT INTO ad_slots (id,member_id,month,start_date,end_date,status,created_at,placement,title,description,link_url) VALUES ('fixture-ad','owner',?,?,?,'active',?,'banner','テスト広告',?,?)`).bind(date.slice(0,7),date,date,now,longUrl,longUrl).run();
  const start=await f('/api/auth/google/start'),state=new URL(start.headers.get('location')).searchParams.get('state'),jar=start.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
  const cb=await f('/api/auth/google/callback?'+new URLSearchParams({state,code:'fake'}),{headers:{cookie:jar}}),token=cb.headers.get('set-cookie').match(/member_session=([^;]+)/)[1];
  await db.prepare(`INSERT INTO social_posts(id,author_id,title,body,visibility,status,created_at,updated_at) VALUES('11111111-1111-4111-8111-111111111111','other','新しい仕事の取り組み','架空企業の活動ブログです。','members','published',?,?),('22222222-2222-4222-8222-222222222222','other','一般公開の活動ブログ','誰でも読める架空の記事です。','public','published',?,?)`).bind(now,now,now,now).run();
  await db.prepare(`INSERT INTO social_features(id,title,subtitle,post_ids,enabled,sort_order) VALUES ('fixture-feature','地域の企業活動','特集見本','["11111111-1111-4111-8111-111111111111"]',1,1),('fixture-feature-two','新しい取り組み','特集見本2','["22222222-2222-4222-8222-222222222222"]',1,2),('fixture-feature-three','経営者のつながり','特集見本3','["11111111-1111-4111-8111-111111111111"]',1,3)`).run();
  await db.prepare("UPDATE social_features SET category='業界特集',body='架空の特集記事本文',member_ids='[\"other\"]',published_at=? WHERE id='fixture-feature'").bind(now).run();
  // 任意でプレゼン用の架空画像を使う。指定がなければテキストのみのfixtureで実行できる。
  if(process.env.SOCIAL_FIXTURE_IMAGE){
    const imageId='33333333-3333-4333-8333-333333333333';
    const image=readFileSync(process.env.SOCIAL_FIXTURE_IMAGE);const bucket=await mf.getR2Bucket('AVATARS');
    await bucket.put('social-images/'+imageId,image,{httpMetadata:{contentType:'image/png'}});
    await db.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(imageId,'other','image/png',now).run();
    await db.prepare('UPDATE social_posts SET image_id=? WHERE author_id=?').bind(imageId,'other').run();
    await db.prepare('UPDATE social_features SET image_id=?').bind(imageId).run();
  }
  const output=process.env.SOCIAL_SCREENSHOT_DIR;
  if(output)mkdirSync(output,{recursive:true});
  for(const width of (process.env.SOCIAL_WIDTHS??'360,390,430').split(',').map(Number)){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});

    const ctx=await browser.newContext({viewport:{width,height:900},locale:'ja-JP',reducedMotion:'no-preference',isMobile:width<=430,hasTouch:width<=430});
    await ctx.route('**/*',async route=>{
      const req=route.request();const url=new URL(req.url());if(url.origin!==base)return route.abort();
      // 本番は Worker の外側の asset routing が処理する。隔離 Worker.fetch では
      // その入口を通らないため、同じビルドから実際の静的ファイルを返す。
      const asset=resolve(root+'/dist/client','.'+url.pathname);
      if(req.method()==='GET'&&asset.startsWith(root+'/dist/client/')&&existsSync(asset)&&statSync(asset).isFile()){
        const mime=asset.endsWith('.css')?'text/css':asset.endsWith('.js')?'application/javascript':asset.endsWith('.svg')?'image/svg+xml':asset.endsWith('.webp')?'image/webp':asset.endsWith('.png')?'image/png':asset.endsWith('.gif')?'image/gif':'application/octet-stream';
        return route.fulfill({status:200,contentType:mime,body:readFileSync(asset)});
      }
      const headers=await req.allHeaders();
      const init={method:req.method(),headers,redirect:'manual'};
      if(!['GET','HEAD'].includes(req.method()))init.body=req.postDataBuffer();
      const res=await worker.fetch(req.url(),init);
      if(process.env.RESPONSIVE_DEBUG && (/\.css(?:$|\?)/.test(req.url())||res.status>=400)) console.log('response',res.status,req.url(),res.headers.get('content-type'));
      const h=Object.fromEntries(res.headers);delete h['content-encoding'];delete h['content-length'];delete h['transfer-encoding'];
      await route.fulfill({status:res.status,headers:h,body:Buffer.from(await res.arrayBuffer())});
    });
    await ctx.addCookies([{name:'member_session',value:token,url:base}]);
    await ctx.addInitScript(()=>{try{localStorage.setItem('tasuki:tutorial:v1','done')}catch{}});
    const page=await ctx.newPage();
    const hydrating=page.waitForResponse(r=>r.url().endsWith('/api/recommendation-keywords'));
    await page.goto(base+'/?tab=mypage',{waitUntil:'domcontentloaded'});await hydrating;

    const postId='22222222-2222-4222-8222-222222222222';
    const readOtherToken='fixture-other-token-012345678901234567890123456789';
    await db.prepare('INSERT OR IGNORE INTO mobile_sessions(token_hash,member_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)').bind(createHash('sha256').update(readOtherToken+':fixture-pepper').digest('hex'),'other',now,new Date(Date.now()+86400000).toISOString(),now).run();
    const getOther=async(stamps)=>{const response=await f('/api/social/posts?id='+postId+(stamps?'&stamps='+stamps:''),{headers:{authorization:'Bearer '+readOtherToken}});assert.equal(response.status,200);return (await response.json()).post.reactions};
    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'一般公開の活動ブログ',exact:true}).click();
    await page.getByRole('heading',{name:'コメント',exact:true}).waitFor();
    const show=()=>page.getByRole('button',{name:'絵文字を追加'}).click();
    const first=page.getByRole('button',{name:'ねこスタンプ ありがとうを送る',exact:true});
    const newFirst=page.getByRole('button',{name:'スタンプ いつも感謝を送る',exact:true});
    const last=page.getByRole('button',{name:'スタンプ 良い一日をを送る',exact:true});
    const src=loc=>loc.locator('img').evaluate(e=>e.currentSrc);
    const waitSrc=async(loc,suffix)=>{await loc.locator('img').waitFor({state:'attached'});await page.waitForFunction(([name,suf])=>Array.from(document.querySelectorAll('button')).find(el=>el.getAttribute('aria-label')===name)?.querySelector('img')?.currentSrc.endsWith(suf),[await loc.getAttribute('aria-label'),suffix]);};
    await show();
    const grid=page.getByLabel('絵文字を選ぶ');await grid.waitFor();
    assert.equal(await grid.locator('button[aria-label^="ねこスタンプ "]').count(),24);
    assert.equal(await grid.locator('button[aria-label^="スタンプ "]').count(),50);
    assert.equal(await grid.getByRole('button',{name:'👏を送る',exact:true}).count(),1);
    await first.scrollIntoViewIfNeeded();await waitSrc(first,'cat-01.gif');
    await waitSrc(last,'friends-50.png');assert.ok((await src(last)).endsWith('.png'));
    if(output)await page.screenshot({path:resolve(output,`${width}-stamp74-top.png`)});
    await first.click();await page.getByRole('button',{name:/ねこスタンプ ありがとう 1件/}).waitFor();
    await show();await newFirst.scrollIntoViewIfNeeded();await waitSrc(newFirst,'friends-01.gif');await waitSrc(first,'cat-01.png');
    await newFirst.click();await page.getByRole('button',{name:/スタンプ いつも感謝 1件/}).waitFor();
    await show();await last.scrollIntoViewIfNeeded();await waitSrc(last,'friends-50.gif');
    await page.emulateMedia({reducedMotion:'reduce'});await waitSrc(last,'friends-50.png');
    if(output)await page.screenshot({path:resolve(output,`${width}-stamp74-last.png`)});
    await page.emulateMedia({reducedMotion:'no-preference'});await waitSrc(last,'friends-50.gif');
    await last.click();await page.getByRole('button',{name:/スタンプ 良い一日を 1件/}).waitFor();
    await show();await page.getByRole('button',{name:'👏を送る',exact:true}).scrollIntoViewIfNeeded();await page.getByRole('button',{name:'👏を送る',exact:true}).click();
    await page.getByRole('button',{name:/👏 1件/}).waitFor();
    const full=await getOther(2);assert.deepEqual(new Set(full.map(r=>r.emoji)),new Set(['stamp:cat-01','stamp:friends-01','stamp:friends-50','👏']));assert.ok(full.every(r=>r.count===1&&!r.reacted));
    assert.deepEqual(new Set((await getOther(1)).map(r=>r.emoji)),new Set(['stamp:cat-01','👏']));
    assert.deepEqual((await getOther(0)).map(r=>r.emoji),['👏']);
    // Reload via the actual entry point, verify durable server state and remove both additions.
    await page.reload({waitUntil:'domcontentloaded'});await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'一般公開の活動ブログ',exact:true}).click();
    await page.getByRole('button',{name:/スタンプ 良い一日を 1件/}).click();await page.getByRole('button',{name:/スタンプ いつも感謝 1件/}).click();
    assert.deepEqual(new Set((await getOther(2)).map(r=>r.emoji)),new Set(['stamp:cat-01','👏']));
    const bad=await f('/api/social/posts',{method:'POST',headers:{authorization:'Bearer '+readOtherToken,'content-type':'application/json'},body:JSON.stringify({action:'react',id:postId,emoji:'stamp:friends-51',reacted:true})});assert.equal(bad.status,400);
    const arbitrary=await f('/api/social/posts',{method:'POST',headers:{authorization:'Bearer '+readOtherToken,'content-type':'application/json'},body:JSON.stringify({action:'react',id:postId,emoji:'https://example.invalid/fake.gif',reacted:true})});assert.equal(arbitrary.status,400);
    console.log('PASS stamps 74, animation visibility + reduced motion, first/last, reload and other member, legacy versions, unauthorized assets',width);await browser.close();browser=undefined;
    await db.prepare('DELETE FROM social_reactions').run();
  }
} finally {await browser?.close();await mf.dispose()}
