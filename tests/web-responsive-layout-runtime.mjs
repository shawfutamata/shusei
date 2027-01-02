// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'responsive-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},outboundService:async req=>new URL(req.url).hostname==='oauth2.googleapis.com'?Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-responsive@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'}):new Response('blocked by layout fixture',{status:403})});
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
  for(const n of [2,3])await db.prepare("INSERT INTO requests(id,author_id,category,title,description,budget_label,area,deadline,status,created_at) VALUES(?,?,'project',?,'架空の追加案件','','',?,'open',?)").bind('responsive-request-'+n,'other','追加の検証案件 '+n,new Date(Date.now()+7*86400000).toISOString().slice(0,10),now).run();
  await db.prepare(`INSERT INTO ad_slots (id,member_id,month,start_date,end_date,status,created_at,placement,title,description,link_url) VALUES ('fixture-ad','owner',?,?,?,'active',?,'banner','テスト広告',?,?)`).bind(date.slice(0,7),date,date,now,longUrl,longUrl).run();
  const start=await f('/api/auth/google/start'),state=new URL(start.headers.get('location')).searchParams.get('state'),jar=start.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
  const cb=await f('/api/auth/google/callback?'+new URLSearchParams({state,code:'fake'}),{headers:{cookie:jar}}),token=cb.headers.get('set-cookie').match(/member_session=([^;]+)/)[1];
  const output=process.env.RESPONSIVE_SCREENSHOT_DIR;
  if(output)mkdirSync(output,{recursive:true});
  for(const width of (process.env.RESPONSIVE_WIDTHS??'320,360,390,430,768,1440').split(',').map(Number)){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});

    const ctx=await browser.newContext({viewport:{width,height:900},locale:'ja-JP',isMobile:width<=430,hasTouch:width<=430});
    await ctx.route('**/*',async route=>{
      const req=route.request();const url=new URL(req.url());if(url.origin!==base)return route.abort();
      // 本番は Worker の外側の asset routing が処理する。隔離 Worker.fetch では
      // その入口を通らないため、同じビルドから実際の静的ファイルを返す。
      const asset=resolve(root+'/dist/client','.'+url.pathname);
      if(req.method()==='GET'&&asset.startsWith(root+'/dist/client/')&&existsSync(asset)&&statSync(asset).isFile()){
        const mime=asset.endsWith('.css')?'text/css':asset.endsWith('.js')?'application/javascript':asset.endsWith('.svg')?'image/svg+xml':asset.endsWith('.webp')?'image/webp':asset.endsWith('.png')?'image/png':'application/octet-stream';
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
    const checks=[];
    async function check(label,selector){
      const data=await page.locator(selector).first().evaluate(el=>{const rect=el.getBoundingClientRect();return {width:el.clientWidth,scroll:el.scrollWidth,left:rect.left,right:rect.right,view:innerWidth}});
      assert.ok(data.scroll<=data.width+2,`${width} ${label}: ${JSON.stringify(data)}`);
      assert.ok(data.left>=-2&&data.right<=data.view+2,`${width} ${label}: viewport ${JSON.stringify(data)}`);
      checks.push(label);console.log('CHECK',width,label,data.width,data.scroll); if(output&&[360,390,430].includes(width))await page.screenshot({path:resolve(output,`${width}-${label}.png`)});
    }
    const hydrating=page.waitForResponse(r=>r.url().endsWith('/api/recommendation-keywords'));
    await page.goto(base+'/?tab=mypage',{waitUntil:'domcontentloaded'});await hydrating;
    await page.locator('.nav-home').click();await page.locator('.hero-carousel').waitFor();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.app-shell')).overflowY==='auto',{},{timeout:15000});
    await check('home','.app-shell');
    assert.equal(await page.locator('.home-ad-campaign').count(),0);
    assert.equal(await page.locator('.hero-image-slide').count(),1);
    const gap=await page.evaluate(()=>{const hero=document.querySelector('.hero-carousel');return hero.nextElementSibling.getBoundingClientRect().top-hero.getBoundingClientRect().bottom});
    assert.ok(gap>=28,`${width}: banner gap ${gap}`);
    await page.getByRole('button',{name:'プロフィールを見る'}).click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();assert.equal(await page.locator('.modal:has(.member-social-profile)').count(),0);await page.locator('.nav-mypage').click();await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/基本情報を編集/}).click();
    await page.locator('#own-industries').waitFor();
    for(const id of ['#own-industries','#notify-industries']){
      const e=page.locator(id);await e.scrollIntoViewIfNeeded();
      await e.locator('input').fill('入力テスト');assert.equal(await e.locator('input').inputValue(),'入力テスト');
      const size=await e.locator('.profile-industry-entry').evaluate(el=>({input:el.querySelector('input').getBoundingClientRect().width,entry:el.clientWidth,button:el.querySelector('button').getBoundingClientRect().width}));
      assert.ok(size.input>=Math.min(120,size.entry*.5),`${width} ${id} input squeezed ${JSON.stringify(size)}`);
      assert.ok(size.button<size.entry*.55,`${width} ${id} button too wide`);
      await check(id.slice(1),id);
    }
    await page.locator('.nav-mypage').click();await page.locator('.own-profile-tools .nav-ads').click();await page.locator('.ad-panel').waitFor();await check('ads','.modal-scroll');await check('ad-panel','.ad-panel');
    await page.getByRole('button',{name:/無料で広告を申し込む/}).click();await check('ad-placement','.modal-scroll');
    await page.getByRole('button',{name:'次へ：掲載内容'}).click();await page.locator('.ad-fields').waitFor();
    await page.locator('.ad-fields input').first().fill('架空の広告');await page.locator('.ad-fields textarea').fill(longUrl);await page.locator('.ad-fields input').nth(1).fill(longUrl);await check('ad-content','.modal-scroll');
    await page.getByRole('button',{name:'次へ：掲載期間の指定'}).click();await check('ad-period','.modal-scroll');
    await page.getByRole('button',{name:'次へ：内容のご確認'}).click();await check('ad-confirm','.modal-scroll');
    const action=await page.locator('.ad-step-actions').evaluate(e=>({width:e.clientWidth,submit:e.querySelector('.submit-button').getBoundingClientRect().width}));assert.ok(action.submit>=action.width-2,`${width} confirm submit width ${JSON.stringify(action)}`);
    await page.locator('.modal-back').click();
    await page.locator('.nav-mypage').click();await page.locator('.own-profile-tools .nav-ads').click();await page.locator('.ad-slot').waitFor();
    await page.getByRole('button',{name:'編集する',exact:true}).first().click();await check('ad-edit','.modal-scroll');
    await page.locator('.modal-back').click();await page.locator('.nav-mypage').click();await page.locator('.own-profile-tools .nav-ads').click();await page.locator('.ad-slot').waitFor();
    await page.getByRole('button',{name:'掲載レポートを見る'}).click();await page.locator('.ad-analytics').waitFor();await check('ad-report','.modal-scroll');
    await page.getByRole('button',{name:'掲載期間を延長する',exact:true}).first().click();await page.locator('.ad-extend').waitFor();await check('ad-extend','.modal-scroll');
    await page.locator('.modal-back').click();await page.locator('.nav-home').click();await page.locator('.hero-image-slide').click();await check('ad-detail','.modal-scroll');await page.locator('.modal-back').click();
    await page.locator('.nav-post').click();await page.getByRole('button',{name:'案件を投稿する',exact:true}).click();await page.locator('.modal-scroll').waitFor();await check('post','.modal-scroll');const requestForm=page.getByRole('dialog');assert.equal(await requestForm.getByText(/ひとことで大丈夫です|投稿ルール|どれも任意です/).count(),0);await requestForm.getByRole('button',{name:/詳しく書く/}).click();assert.equal(await requestForm.getByText(/任意|最大20,000文字/).count(),0);const requestTitle=requestForm.getByRole('textbox',{name:'タイトル'});assert.equal(await requestTitle.getAttribute('required'),'');await requestTitle.fill('隔離案件テスト');await requestForm.locator('textarea[name=description]').fill('架空案件本文');assert.ok(Number(await requestForm.locator('textarea[name=description]').getAttribute('maxlength'))>=600);await check('post-detail','.modal-scroll');await page.locator('.modal-back').click();
    await page.locator('.nav-messages').click();await check('messages','.app-shell');
    await page.locator('.nav-mypage').click();await page.locator('.profile-own-settings').waitFor();await check('profile','.app-shell');await page.locator('.profile-own-settings').click();await check('settings','.app-shell');await page.getByRole('button',{name:'戻る',exact:true}).click();await page.locator('.own-profile-tools').waitFor();await check('mypage','.app-shell');
    const searchIcon=page.locator('.header-search');const searchGeometry=await searchIcon.evaluate(el=>{const r=el.getBoundingClientRect(),c=getComputedStyle(el);return {width:r.width,height:r.height,border:c.borderTopWidth,text:el.textContent?.trim(),bg:c.backgroundColor,label:el.getAttribute('aria-label')}});assert.ok(searchGeometry.width>=44&&searchGeometry.height>=44&&searchGeometry.border==='0px'&&searchGeometry.text===''&&searchGeometry.bg==='rgba(0, 0, 0, 0)'&&searchGeometry.label==='案件を探す',JSON.stringify(searchGeometry));await searchIcon.click();await check('search','.app-shell');
    await page.locator('.nav-home').click();const outer=await page.getByRole('tablist',{name:'ホームの表示'}).evaluate(el=>({border:getComputedStyle(el).borderTopWidth,bg:getComputedStyle(el).backgroundColor,selected:getComputedStyle(el.querySelector('[aria-selected=true]')).backgroundColor}));assert.ok(outer.border==='0px'&&outer.bg==='rgba(0, 0, 0, 0)'&&outer.selected==='rgb(15, 95, 196)',JSON.stringify(outer));await page.locator('.home-request-grid .home-request-open').filter({hasText:'Web開発で一緒に働く人を探しています'}).first().click();await check('request-detail','.modal-scroll');await page.locator('.modal-back').click();for(const n of [2,3]){await page.locator('.home-request-grid .home-request-open').filter({hasText:'追加の検証案件 '+n}).click();await page.locator('.modal-back').click()}await page.locator('.matching-grid .home-request-card').first().waitFor();await page.waitForFunction(()=>document.querySelector('.matching-grid .home-card-row')?.children.length>=3);const alignment=await page.evaluate(()=>{const grid=document.querySelector('.home-request-grid'),rail=document.querySelector('.matching-grid .home-card-row'),head=document.querySelector('.matching-grid .home-section-heading');return {recommended:grid.firstElementChild.getBoundingClientRect().left,history:rail.firstElementChild.getBoundingClientRect().left,heading:head.getBoundingClientRect().left,scrollLeft:rail.scrollLeft,overflow:rail.scrollWidth>rail.clientWidth,padding:getComputedStyle(rail).scrollPaddingInlineStart}});assert.ok(alignment.overflow&&alignment.padding==='16px'&&Math.abs(alignment.recommended-alignment.history)<=1&&Math.abs(alignment.heading-alignment.history)<=1,JSON.stringify(alignment));console.log('MATCHED HOME START',width,alignment);const cardSizes=await page.evaluate(()=>{const get=el=>{const {width,height}=el.getBoundingClientRect();const cover=el.querySelector('.home-request-cover').getBoundingClientRect();return {width,height,ratio:cover.width/cover.height}};return [get(document.querySelector('.home-request-grid .home-request-card')),get(document.querySelector('.matching-grid .home-request-card'))]});assert.ok(Math.abs(cardSizes[0].width-cardSizes[1].width)<=1&&Math.abs(cardSizes[0].height-cardSizes[1].height)<=1&&cardSizes.every(c=>Math.abs(c.ratio-1.5)<.02),JSON.stringify(cardSizes));console.log('MATCHED HOME CARDS',width,cardSizes);const cardRows=await page.locator('.home-request-grid .home-request-card,.matching-grid .home-request-card').evaluateAll(nodes=>nodes.map(n=>{const b=n.querySelector('.home-budget-line'),i=n.querySelector('.home-industry-line'),r=n.getBoundingClientRect();return {budget:b?.textContent,industry:i?.textContent,bottom:i?.getBoundingClientRect().bottom,cardBottom:r.bottom,rows:i&&b?i.getBoundingClientRect().top>=b.getBoundingClientRect().bottom:false}}));assert.ok(cardRows.length>=2&&cardRows.every(c=>c.budget?.startsWith('予算：')&&c.industry?.startsWith('業種：')&&c.rows&&c.bottom<=c.cardBottom+1),JSON.stringify(cardRows));if(output&&width===390){await page.locator('.home-listing').first().evaluate(el=>el.scrollIntoView({block:'start'}));await page.screenshot({path:resolve(output,'390-matched-home-cards.png')});}for(const name of ['おすすめ案件','おすすめ会員','閲覧履歴']){await page.getByRole('tab',{name}).click();await check(name,'.app-shell')}
    console.log('PASS',width,checks.join(', '));await browser.close();browser=undefined;
  }
} finally {await browser?.close();await mf.dispose()}
