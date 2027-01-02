// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'board-viewport-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},outboundService:async req=>new URL(req.url).hostname==='oauth2.googleapis.com'?Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-responsive@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'}):new Response('blocked by layout fixture',{status:403})});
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
  for(const width of ('390,1440').split(',').map(Number)){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});

    const ctx=await browser.newContext({viewport:{width,height:900},locale:'ja-JP',...(width===390?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',deviceScaleFactor:3}:{}),reducedMotion:'reduce',isMobile:width<=430,hasTouch:width<=430});
    let disposing=false;await ctx.route('**/*',async route=>{try{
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
    }catch(e){if(!disposing)throw e;} });
    await ctx.addCookies([{name:'member_session',value:token,url:base}]);
    await ctx.addInitScript(()=>{try{localStorage.setItem('tasuki:tutorial:v1','done')}catch{}});
    const page=await ctx.newPage();

    const hydrating=page.waitForResponse(r=>r.url().endsWith('/api/recommendation-keywords'));
    const longBody=Array.from({length:25},(_,n)=>'■ 架空見出し '+(n+1)+'\n'+('これは架空の記事本文です。会員同士の仕事を紹介するテスト。'.repeat(5))+'\nロビーのお花： https://tasuki.club/?request=responsive-request').join('\n\n');
    await db.prepare("UPDATE social_features SET body=? WHERE id='fixture-feature'").bind(longBody).run();
    await db.prepare("UPDATE social_posts SET body=? WHERE id='11111111-1111-4111-8111-111111111111'").bind(longBody).run();
    await page.goto(base+'/?tab=mypage',{waitUntil:'domcontentloaded'});await hydrating;
    const stable=async label=>{
      await page.waitForFunction(()=>document.documentElement.classList.contains('tasuki-board-mounted'));
      const check=await page.evaluate(()=>{
        const nav=document.querySelector('.bottom-nav'), shell=document.querySelector('.app-shell'), vv=visualViewport;
        return {bottom:nav.getBoundingClientRect().bottom,viewport:document.documentElement.classList.contains('tasuki-board-keyboard')?(vv?.height??innerHeight)+(vv?.offsetTop??0):innerHeight,gutter:innerWidth>480?16:0,rootScroll:window.scrollY,rootHeight:document.documentElement.scrollHeight,windowHeight:innerHeight,shellHeight:shell.clientHeight,shellScroll:shell.scrollHeight,shellTop:shell.scrollTop};
      });
      assert.ok(Math.abs(check.bottom+check.gutter-check.viewport)<=2,label+' '+JSON.stringify(check));
      assert.equal(check.rootScroll,0,label+' document scroll');
      assert.ok(check.rootHeight<=check.windowHeight+2,label+' root overflow');
      return check;
    }
    await page.locator('.nav-home').click();await page.getByRole('button',{name:/地域の企業活動/}).waitFor();await stable('home');
    await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:500,behavior:'instant'}));await stable('home scroll');
    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();await stable('feed');
    await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:500,behavior:'instant'}));await stable('feed scroll');
    if(width===390){
      // iOS/PWA にキーボード縮小値が残った場合を再現。表示可能な実layoutは900px、報告値だけ540px。
      await page.evaluate(()=>{const vv=visualViewport;Object.defineProperty(vv,'height',{configurable:true,get:()=>540});vv.dispatchEvent(new Event('resize'));});
      await page.waitForTimeout(250);
      const actual=await page.evaluate(()=>({navBottom:document.querySelector('.bottom-nav').getBoundingClientRect().bottom,layout:innerHeight,reported:visualViewport.height,active:document.activeElement?.tagName,inline:document.documentElement.style.getPropertyValue('--board-height')}));
      console.log('stale viewport reproduction',JSON.stringify(actual));
      if(output)await page.screenshot({path:resolve(output,'390-stale-feed-after.png')});
      assert.ok(actual.navBottom>=actual.layout-2,'footer collapsed into keyboard-height gap '+JSON.stringify(actual));
      assert.equal(actual.inline,'','no persistent JS height');
      await page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
      await stable('non-edit stale restored');

    }
    await page.locator('.nav-home').click();await page.getByRole('button',{name:/地域の企業活動/}).click();
    await page.getByRole('heading',{name:'架空見出し 1',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'特集記事',exact:true}).count(),0);
    const link=page.getByRole('link',{name:'ロビーのお花',exact:true}).first();await link.waitFor();assert.equal(await link.getAttribute('href'),'https://tasuki.club/?request=responsive-request');
    const aligned=await page.locator('article').first().evaluate(el=>{const xs=[el.querySelector('[class*="featureHeroFallback"]'),el.querySelector('[class*="featureMeta"]'),el.querySelector('h1'),el.querySelector('[class*="featureLead"]'),el.querySelector('[class*="richArticle"]')];return xs.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right]})});
    assert.ok(aligned.every(x=>Math.abs(x[0]-aligned[0][0])<=1&&Math.abs(x[1]-aligned[0][1])<=1),'article content alignment '+JSON.stringify(aligned));await stable('detail start');if(output)await page.screenshot({path:resolve(output,`${width}-feature-top.png`)});
    await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:1200,behavior:'instant'}));const middle=await stable('detail scroll');assert.ok(middle.shellTop>=1000);
    if(output)await page.screenshot({path:resolve(output,`${width}-feature-middle.png`)});
    if(width===390){await page.setViewportSize({width,height:670});await page.waitForFunction(()=>Math.abs(document.querySelector('.bottom-nav').getBoundingClientRect().bottom-innerHeight)<2);await stable('iphone resized');if(output)await page.screenshot({path:resolve(output,'390-feature-resized.png')});await page.setViewportSize({width,height:900});}
    await page.locator('.nav-messages').click();await page.getByRole('heading',{name:'メッセージ'}).waitFor();await stable('messages');
    if(width===390){
      const simulate=async field=>{
        await field.waitFor({state:'visible'});await field.scrollIntoViewIfNeeded();await field.focus();
        await page.evaluate(()=>{const vv=visualViewport;Object.defineProperty(vv,'height',{configurable:true,get:()=>540});vv.dispatchEvent(new Event('resize'));});
        await page.waitForFunction(()=>document.documentElement.classList.contains('tasuki-board-keyboard'));
        await page.waitForTimeout(300);
        const m=await field.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,nav:document.querySelector('.bottom-nav').getBoundingClientRect().bottom,reported:visualViewport.height,layout:innerHeight,active:document.activeElement===el,rootScroll:scrollY}));
        assert.ok(m.active&&Math.abs(m.nav-m.reported)<=2&&m.bottom<=m.reported+2,m && 'input hidden '+JSON.stringify(m));
        return m;
      }
      const restored=async label=>{
        await page.waitForFunction(()=>!document.documentElement.classList.contains('tasuki-board-keyboard')&&Math.abs(document.querySelector('.bottom-nav').getBoundingClientRect().bottom-innerHeight)<2);
        const m=await page.evaluate(()=>({bottom:document.querySelector('.bottom-nav').getBoundingClientRect().bottom,layout:innerHeight,reported:visualViewport.height,height:document.documentElement.style.getPropertyValue('--board-height'),occlusion:document.documentElement.style.getPropertyValue('--board-occluded'),rootScroll:scrollY}));
        assert.ok(m.bottom>=m.layout-2&&!m.height&&!m.occlusion&&!m.rootScroll,label+' '+JSON.stringify(m));console.log('PASS restored',label,JSON.stringify(m));
      }
      const cleanup=async()=>page.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));});
      const keyboard=async(field,label)=>{
        console.log('PASS editing',label,JSON.stringify(await simulate(field)));
        if(output)await page.screenshot({path:resolve(output,`390-keyboard-${label}.png`)});
        // No viewport-resize event arrives on blur; stale 540px remains. CSS must restore full height.
        await field.evaluate(el=>el.blur());await restored(label);await cleanup();
      };
      await keyboard(page.getByLabel('メッセージを検索'),'message-search');
      await page.locator('.message-main').first().click();
      await keyboard(page.locator('.chat-form textarea'),'dm');
      await page.locator('.modal-back').click();
      await page.locator('.nav-feed').click();await page.getByRole('button',{name:'投稿・検索メニューを開く'}).click();await page.getByRole('group',{name:'アクションメニュー'}).getByRole('button',{name:'ブログを書く'}).click();
      await keyboard(page.getByPlaceholder('会社の活動や新商品、イベントなどを紹介しましょう。'),'blog');
      await page.locator('.nav-mypage').click();await page.locator('.profile-own-settings').click();await page.locator('.nav-ads').click();
      await page.getByRole('button',{name:/無料で広告を申し込む/}).click();await page.getByRole('button',{name:'次へ：掲載内容'}).click();
      await keyboard(page.locator('.ad-fields textarea'),'ad');
      await page.locator('.modal-back').click();
      await page.locator('.nav-messages').click();
      const field=page.getByLabel('メッセージを検索');
      await simulate(field);await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await restored('PWA pageshow focused');await field.evaluate(el=>el.blur());await cleanup();
      await simulate(field);await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await restored('PWA visibility focused');await field.evaluate(el=>el.blur());await cleanup();
      await simulate(field);await page.locator('.nav-feed').click();await restored('tab navigation stale');await cleanup();
      // Rotation while stale is present also clears the transient state; anchor to layout edges.
      await page.locator('.nav-messages').click();await simulate(field);await page.setViewportSize({width:844,height:390});await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));await page.waitForFunction(()=>Math.abs(document.querySelector('.bottom-nav').getBoundingClientRect().bottom-(innerHeight-16))<2);
      await cleanup();await page.setViewportSize({width,height:900});await page.waitForFunction(()=>Math.abs(document.querySelector('.bottom-nav').getBoundingClientRect().bottom-innerHeight)<2);
      console.log('PASS orientation recovery');
      // When a focused form disappears (e.g. submit or a conditional dialog),
      // a browser may omit focusout. Preserve the full layout even with stale vv.
      await field.evaluate(el=>el.blur());await simulate(field);await field.evaluate(el=>el.remove());await restored('focused element removed');await cleanup();
      await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.documentElement.classList.contains('tasuki-board-mounted'));

    }
    await page.locator('.nav-mypage').click();await stable('mypage');
    console.log('PASS board viewport',width,'portrait, scroll, resize, feature link');
    disposing=true;await page.waitForLoadState('networkidle');await browser.close();browser=undefined;
  }
}finally{await browser?.close();await mf.dispose();}
