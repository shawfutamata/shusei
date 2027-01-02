// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('.');
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'profile-sns-mock-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},outboundService:async req=>new URL(req.url).hostname==='oauth2.googleapis.com'?Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-responsive@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'}):new Response('blocked by layout fixture',{status:403})});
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
  await db.prepare("UPDATE members SET company='株式会社ExampleJam',position_title='代表取締役',facebook_url='https://www.facebook.com/fixture-profile' WHERE id='owner'").run();
  await db.prepare("UPDATE members SET company='株式会社テスト企画',position_title='代表',facebook_url='https://www.facebook.com/fixture-profile' WHERE id='other'").run();
  // 任意でプレゼン用の架空画像を使う。指定がなければテキストのみのfixtureで実行できる。
  if(process.env.SOCIAL_FIXTURE_IMAGE){
    const imageId='33333333-3333-4333-8333-333333333333';
    const image=readFileSync(process.env.SOCIAL_FIXTURE_IMAGE);const bucket=await mf.getR2Bucket('AVATARS');
    await bucket.put('social-images/'+imageId,image,{httpMetadata:{contentType:'image/png'}});
    await db.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(imageId,'other','image/png',now).run();
    await db.prepare('UPDATE social_posts SET image_id=? WHERE author_id=?').bind(imageId,'other').run();
    await db.prepare('UPDATE social_features SET image_id=?').bind(imageId).run();
  }
  const bucket=await mf.getR2Bucket('AVATARS');
  // 既存のカバーが設定されていても、新UIは読み込まず、保存データも保全する。
  const coverKey='profile-designs/44444444-4444-4444-8444-444444444444';
  const coverBytes=readFileSync(root+'/tests/profile-thumb-fixture.png');
  await bucket.put(coverKey,coverBytes,{httpMetadata:{contentType:'image/png'}});
  await db.prepare("INSERT INTO profile_designs(member_id,cover_key,background_key,preset,theme,updated_at) VALUES('owner',?,'','blue','orange',?)").bind(coverKey,now).run();
  for(const [member,imgId] of [['owner','55555555-5555-4555-8555-555555555555'],['other','66666666-6666-4666-8666-666666666666']]){
    await bucket.put('social-images/'+imgId,readFileSync(root+'/tests/profile-thumb-fixture.png'),{httpMetadata:{contentType:'image/png'}});
    await db.prepare('INSERT INTO social_images VALUES (?,?,?,?)').bind(imgId,member,'image/png',now).run();
  }
  await db.prepare("INSERT INTO social_posts(id,author_id,title,body,visibility,status,image_id,created_at,updated_at) VALUES('88888888-8888-4888-8888-888888888888','owner','地域とのつながりを育てる活動','架空記事の本文','members','published','55555555-5555-4555-8555-555555555555',?,?),('99999999-9999-4999-8999-999999999999','owner','今年の事業方針','架空記事の本文','members','published',NULL,?,?)").bind(now,now,now,now).run();
  await db.prepare("UPDATE social_posts SET image_id='66666666-6666-4666-8666-666666666666' WHERE id='22222222-2222-4222-8222-222222222222'").run();
  await db.prepare("UPDATE requests SET image_version=1,image_count=1 WHERE id='responsive-request'").run();
  await bucket.put('request-thumbs/responsive-request',coverBytes,{httpMetadata:{contentType:'image/png'}});
  await bucket.put('request-images/responsive-request',coverBytes,{httpMetadata:{contentType:'image/png'}});
  for(const [id,author,title,version] of [['own-request','owner','新規デザインのご相談',1],['own-noimage','owner','撮影パートナーを探しています',0],['other-noimage','other','イベント運営のご相談',0]]){
    await db.prepare("INSERT INTO requests(id,author_id,category,title,description,budget_label,area,deadline,status,created_at,image_version,image_count) VALUES(?,?,'project',?,'架空の内容','','',?,'open',?,?,?)").bind(id,author,title,new Date(Date.now()+7*86400000).toISOString().slice(0,10),now,version,version).run();
    if(version){await bucket.put('request-thumbs/'+id,coverBytes,{httpMetadata:{contentType:'image/png'}});await bucket.put('request-images/'+id,coverBytes,{httpMetadata:{contentType:'image/png'}});}
  }
  await db.prepare("INSERT INTO social_reactions(post_id,member_id,emoji) VALUES('88888888-8888-4888-8888-888888888888','other','stamp:cat-01')").run();

  const output=process.env.SOCIAL_SCREENSHOT_DIR;
  if(output)mkdirSync(output,{recursive:true});
  for(const width of (process.env.SOCIAL_WIDTHS??'390').split(',').map(Number)){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});

    const ctx=await browser.newContext({viewport:{width,height:844},locale:'ja-JP',reducedMotion:'reduce',isMobile:width<=430,hasTouch:width<=430});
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
    await page.route('**/api/referral',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({degraded:true,code:'',url:'',invitedCount:0,activeCount:0,waitingCount:0,freeMonths:false,billing:{ready:false,yearly:false,hasCustomer:false}})}),{times:1});
    const coverRequests=[];page.on('request',r=>{if(/\/api\/profile\/design\/image\/[^/]+\/cover(?:[?]|$)/.test(r.url()))coverRequests.push(r.url())});
    const assertCompactProfile=async () => {
      assert.equal(await page.locator('.member-social-cover,.member-social-profile img[alt="カバー画像"]').count(),0);assert.equal(await page.locator('.member-social-profile .profileReaction').count(),0);
      const gap=await page.locator('.member-social-profile').evaluate(el=>{
        const cover=el.querySelector('.member-profile-cover').getBoundingClientRect(),frame=el.getBoundingClientRect(),card=el.querySelector('.member-social-card').getBoundingClientRect(),avatar=el.querySelector('.member-social-card .member-avatar').getBoundingClientRect(),head=el.querySelector('.member-social-card .member-head b').getBoundingClientRect(),gear=el.querySelector('.profile-own-settings')?.getBoundingClientRect();
        return {coverHeight:cover.height,gap:card.top-frame.top,avatar:avatar.top-card.top,avatarWidth:avatar.width,avatarHeight:avatar.height,center:Math.abs((avatar.left+avatar.right-card.left-card.right)/2),name:head.top-avatar.bottom,gearFits:!gear||(gear.right<=card.right&&gear.top>=cover.top&&gear.bottom<=cover.bottom)};
      });
      assert.ok(gap.coverHeight===176&&gap.gap===156&&gap.avatar===-62&&gap.avatarWidth===116&&gap.avatarHeight===116&&gap.center<1&&gap.name>=0&&gap.gearFits,JSON.stringify(gap));
      console.log('compact profile top and avatar gap',gap);
    };

    await db.prepare("UPDATE members SET company_pr='地域の事業者同士のつながりを大切にしています。新しいプロジェクトにも挑戦中です。',facebook_url='https://www.facebook.com/fixture-profile' WHERE id='owner'").run();
    await db.prepare("UPDATE members SET company_pr='これからも皆さまと新しい仕事を作っていきたいです。' WHERE id='other'").run();
    const hydrating=page.waitForResponse(r=>r.url().endsWith('/api/recommendation-keywords'));
    await page.goto(base+'/?tab=mypage',{waitUntil:'domcontentloaded'});await hydrating;
    const assertNav=async(name)=>{
      const nav=page.locator('.bottom-nav');assert.equal(await nav.locator('button').count(),4);
      assert.equal(await nav.locator('small').count(),0);
      const current=nav.locator('button[aria-current="page"]');assert.equal(await current.count(),1);assert.ok((await current.getAttribute('aria-label')).startsWith(name));
      const g=await nav.evaluate(el=>{const b=el.getBoundingClientRect(),x=el.querySelector('button.active'),r=x.getBoundingClientRect(),p=getComputedStyle(el,'::before');return {navBottom:b.bottom,viewport:innerHeight,buttonWidth:r.width,buttonHeight:r.height,pill:p.borderRadius,bg:p.backgroundColor,active:getComputedStyle(x).backgroundColor,visibleLabels:[...el.querySelectorAll('button')].filter(b=>b.innerText.replace(/\s|[0-9+]/g,'')).length}});
      assert.ok(g.buttonWidth>=44&&g.buttonHeight>=44&&g.pill==='999px'&&g.active==='rgb(255, 255, 255)'&&g.visibleLabels===0,JSON.stringify(g));console.log('floating nav',name,g);
    };
    await page.locator('.nav-home').click();await page.getByRole('button',{name:/地域の企業活動/}).waitFor();await assertNav('ホーム');if(output)await page.screenshot({path:resolve(output,width+'-nav-home.png')});
    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();await assertNav('ブログ');if(output)await page.screenshot({path:resolve(output,width+'-nav-feed.png')});
    await page.locator('.nav-messages').click();await page.getByRole('heading',{name:'メッセージ',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'新規メッセージ'}).count(),0);await page.getByRole('textbox',{name:'メッセージを検索'}).waitFor();await page.getByRole('button',{name:'未読',exact:true}).waitFor();await assertNav('メッセージ');if(output)await page.screenshot({path:resolve(output,width+'-nav-messages.png')});await page.locator('.message-main').first().click();await page.locator('.chat-form textarea').waitFor();await page.locator('.modal-back').click();await page.getByLabel('メッセージを検索').waitFor();
    await page.locator('.nav-mypage').click();
    await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();
    await page.locator('.member-plan-badge').getByText('無料会員').waitFor();assert.equal(await page.locator('.own-profile-status,.own-rank-progress,.member-rank').count(),0);
    assert.equal(await page.getByRole('button',{name:/プロフィールを編集/}).count(),0);
    assert.equal(await page.locator('.bottom-nav small').count(),0);assert.equal(await page.locator('.nav-mypage').getAttribute('aria-label'),'プロフィール');
    await assertCompactProfile();await assertNav('プロフィール');if(output)await page.screenshot({path:resolve(output,width+'-nav-profile.png')});
    const assertFacebookProfile=async(who)=>{
      const profile=page.locator('.member-social-profile'),link=profile.locator('a.profile-facebook-icon');await link.waitFor();assert.equal(await link.getAttribute('href'),'https://www.facebook.com/fixture-profile');assert.equal(await link.getAttribute('target'),'_blank');assert.ok((await link.getAttribute('rel')).includes('noopener'));assert.equal(await profile.locator('a.facebook-link').count(),1);
      const layout=await profile.evaluate(el=>{const name=el.querySelector('.member-identity-top b'),company=el.querySelector('.member-company-name'),fb=el.querySelector('.profile-facebook-icon'),gear=el.querySelector('.profile-own-settings'),c=company.getBoundingClientRect(),n=name.getBoundingClientRect(),f=fb.getBoundingClientRect(),g=gear?.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(company);return {company:company.textContent,oneLine:range.getClientRects().length===1,belowName:c.top>=n.bottom,positionHidden:!el.querySelector('.member-position-title'),facebookWidth:f.width,facebookHeight:f.height,fbBeforeGear:!g||f.right<=g.left,fbFits:f.bottom<=n.top&&f.right<=el.getBoundingClientRect().right,companyFits:company.scrollWidth<=company.clientWidth+1}});assert.equal(layout.company,who==='self'?'株式会社ExampleJam':'株式会社テスト企画');assert.ok(layout.oneLine&&layout.belowName&&layout.positionHidden&&layout.facebookWidth===44&&layout.facebookHeight===44&&layout.fbBeforeGear&&layout.fbFits&&layout.companyFits,JSON.stringify(layout));console.log('Facebook profile identity layout',width,who,layout);
      if(output)await profile.locator('.member-social-card').screenshot({path:resolve(output,width+'-facebook-company-'+who+'.png')});
      const business=profile.locator('.profile-business-card');await business.waitFor();assert.equal(await profile.locator('.member-social-card .profile-business-card').count(),0);await business.getByText('業種',{exact:true}).waitFor();assert.equal(await business.getByText('役職',{exact:true}).count(),1);if(output){await business.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-business-card-'+who+'.png')})}assert.equal(await business.getByRole('button').count(),0);assert.equal(await business.getByText('その他',{exact:true}).count(),0);const safety=profile.getByRole('button',{name:'通報・ブロック',exact:true});assert.equal(await safety.count(),who==='self'?0:1);if(who==='other'){await safety.click();const businessDialog=page.getByRole('dialog',{name:'通報・ブロック'});await businessDialog.waitFor();assert.equal(await businessDialog.getByRole('button',{name:'この会員をブロック'}).count(),1);assert.equal(await businessDialog.getByRole('button',{name:'この会員に異議申し立て'}).count(),1);if(output)await page.screenshot({path:resolve(output,width+'-business-safety.png')});await page.keyboard.press('Escape');await businessDialog.waitFor({state:'hidden'});}

      const long=await profile.locator('.member-company-name').evaluate(el=>{const old=el.textContent;el.textContent='株式会社非常に長い架空企業名テスト連携事業開発推進ユニット';const fit=el.scrollWidth<=el.clientWidth+1;el.textContent=old;return fit});assert.ok(long,'long company wraps without clipping');
    };
    await assertFacebookProfile('self');
    const assertThumb=async(title,otherTitle)=>{
      const row=page.getByRole('button',{name:new RegExp(title)}).first();await row.waitFor();
      await row.locator('img').waitFor({state:'visible'});await row.locator('img').evaluate(img=>img.decode());
      const thumb=await row.locator('img').evaluate(img=>({width:img.clientWidth,height:img.clientHeight,fit:getComputedStyle(img).objectFit,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight}));
      assert.ok(Math.abs(thumb.width/thumb.height-1.5)<0.01&&thumb.fit==='cover'&&thumb.naturalWidth===1200&&thumb.naturalHeight===600,JSON.stringify(thumb));
      const missing=page.getByRole('button',{name:new RegExp(otherTitle)}).first();await missing.waitFor();
      assert.equal(await missing.locator('svg').count(),1);assert.equal(await missing.locator('img').count(),0);
      console.log('3:2 photo and no-image icon',thumb);
      return row;
    };
    const selfThumb=await assertThumb('地域とのつながりを育てる活動','今年の事業方針');
    assert.equal(await page.locator('.own-profile-page .member-social-profile').count(),1);
    assert.equal(await page.locator('.modal:has(.member-social-profile)').count(),0);
    const privateTools=page.getByRole('region',{name:'自分だけのメニュー'});await privateTools.waitFor();
    for(const name of ['オファー','自分の投稿','ブログ管理','広告管理','探す目的','仲間を招待'])await privateTools.getByRole('button',{name,exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'マイページ',exact:true}).count(),0);const tiles=await privateTools.locator('.own-tools-grid button').evaluateAll(els=>els.map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})));assert.equal(tiles.length,6);assert.equal(await privateTools.getByRole('button',{name:'ブログ管理',exact:true}).locator('svg.nav-icon').count(),1);const icons=await privateTools.locator('.own-tools-icon').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().width));assert.ok(icons.every(w=>Math.abs(w-27)<.1),JSON.stringify(icons));assert.ok(tiles.every(t=>Math.abs(t.w-t.h)<1&&Math.abs(t.w-tiles[0].w)<1&&t.w>=44),JSON.stringify(tiles));if(output){await privateTools.evaluate(el=>el.scrollIntoView({block:'center'}));await page.screenshot({path:resolve(output,width+'-profile-square-tools.png')});if(process.env.PROFILE_ICON_VARIANTS==='1'&&width===390){for(const size of [27,30,33]){const sheet=await page.addStyleTag({content:`.own-tools-icon,.own-tools-icon svg,.own-tools-icon .mypage-glyph,.own-tools-icon .nav-icon{width:${size}px!important;height:${size}px!important}`});await page.screenshot({path:resolve(output,width+'-profile-icons-'+size+'.png')});await sheet.evaluate(el=>el.remove());}}}assert.equal(await privateTools.getByText(/オファー\s*\d+件/).count(),0);assert.equal(await privateTools.getByRole('button',{name:'オファー',exact:true}).locator('i').count(),0);
    for(const [label,heading] of [['オファー','オファーのやり取り'],['自分の投稿','自分の投稿'],['ブログ管理','下書き・投稿管理']]){await privateTools.getByRole('button',{name:label,exact:true}).click();await page.getByRole('heading',{name:heading,exact:true}).waitFor();await page.locator('.nav-mypage').click();await privateTools.waitFor();}
    await selfThumb.waitFor();assert.equal(await selfThumb.locator('small').count(),1,'profile blog reaction badge hidden');
    await page.getByRole('button',{name:'仕事の依頼',exact:true}).click();
    await assertThumb('新規デザインのご相談','撮影パートナーを探しています');
    if(output){await page.locator('.member-requests').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-profile-self-requests.png')});}
    await page.getByRole('group',{name:'企業プロフィールの表示'}).getByRole('button',{name:'ブログ',exact:true}).click();await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));

    if(output){await page.screenshot({path:resolve(output,width+'-profile-self-design.png')});await selfThumb.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-profile-self-blog-thumbs.png')});}
    await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/会員プラン・特典/}).click();await page.getByRole('heading',{name:'会員プラン・特典'}).waitFor();assert.equal(await page.getByRole('columnheader',{name:/^無料会員/}).count(),1);assert.equal(await page.getByRole('columnheader',{name:/^有料会員/}).count(),1);assert.ok(await page.getByText('広告掲載に会員区分による割引はありません。',{exact:false}).isVisible());if(output){await page.screenshot({path:resolve(output,width+'-membership-plan.png')});await page.getByRole('table').screenshot({path:resolve(output,width+'-membership-comparison.png')});}await page.locator('.nav-mypage').click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();
    await page.locator('.profile-own-settings').click();
    await page.getByRole('button',{name:/プロフィールを編集/}).waitFor();
    await page.getByRole('button',{name:/^通知/}).waitFor();
    if(output)await page.screenshot({path:resolve(output,width+'-profile-settings-design.png')});
    await page.getByRole('button',{name:/仲間を招待する/}).click();await page.getByText('招待情報を読み込めませんでした。',{exact:true}).waitFor({timeout:3000});assert.equal(await page.locator('.invite-stats,.invite-link').count(),0);await page.getByRole('button',{name:'再読み込み',exact:true}).click();await page.locator('.invite-stats').waitFor();const inviteLayout=await page.locator('.invite-stats > div').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {width:r.width,top:r.top,left:r.left,label:el.querySelector('dt')?.textContent}}));assert.equal(inviteLayout.length,2);assert.equal(inviteLayout[0].label,'招待した人');assert.equal(inviteLayout[1].label,'利用中');assert.ok(Math.abs(inviteLayout[0].width-inviteLayout[1].width)<=1&&Math.abs(inviteLayout[0].top-inviteLayout[1].top)<=1&&inviteLayout[1].left>inviteLayout[0].left,JSON.stringify(inviteLayout));await page.getByRole('button',{name:'戻る',exact:true}).click();await page.getByRole('button',{name:/プロフィールを編集/}).waitFor();
    await page.getByRole('button',{name:/プロフィールを編集/}).click();await page.getByRole('heading',{name:'背景画像',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'カバー画像',exact:true}).count(),0);assert.equal(await page.locator('.profile-preview-cover').count(),1);await page.getByRole('heading',{name:'背景パターン'}).waitFor();await page.getByRole('heading',{name:'自分の画像'}).waitFor();assert.equal(await page.getByLabel('カバー画像を選択').count(),0);assert.equal(await page.getByRole('heading',{name:'テーマカラー（アクセント）'}).count(),0);assert.equal(await page.locator('.profile-presets button').count(),16);for(const button of await page.locator('.profile-presets button').all()){await button.locator('img').evaluate(el=>el.decode());assert.ok(await button.locator('img').evaluate(el=>el.naturalWidth>0));}await page.getByRole('button',{name:'マットブラック'}).click();await page.locator('.profile-design-preview .profile-design-backdrop').evaluate(el=>el.decode());if(output){await page.locator('.profile-presets').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-profile-new-presets.png')});}if(output)await page.screenshot({path:resolve(output,width+'-profile-cover-guidance.png')});
    await page.getByRole('button',{name:'保存',exact:true}).click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();await page.locator('.toast').waitFor({state:'hidden'});
    assert.equal((await db.prepare("SELECT cover_key FROM profile_designs WHERE member_id='owner'").first()).cover_key,coverKey);const designRow=await db.prepare("SELECT preset,theme FROM profile_designs WHERE member_id='owner'").first();assert.equal(designRow.preset,'matte-black');assert.equal(designRow.theme,'orange','saved legacy theme unchanged');await page.locator('.member-social-profile .profile-design-backdrop[src$="matte-black.svg"]').waitFor();if(output){await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:resolve(output,width+'-profile-dark-applied.png')});}
    assert.deepEqual(Buffer.from(await (await bucket.get(coverKey)).arrayBuffer()),coverBytes);
    assert.equal(coverRequests.length,0,'旧カバー画像はプロフィールでも編集でも取得されない');
    // Prior cover-only users may explicitly choose their image, then a preset without deletion.
    await page.locator('.profile-own-settings').click();
    await page.getByRole('button',{name:/プロフィールを編集/}).click();
    await page.getByRole('button',{name:'自分の画像に戻す'}).click();
    await page.locator('.profile-preview-cover img[src*="/cover?"]').evaluate(el=>el.decode());
    await page.getByRole('button',{name:'保存',exact:true}).click();
    await page.locator('.member-profile-cover img[src*="/cover?"]').evaluate(el=>el.decode());
    if(output){await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:resolve(output,width+'-profile-custom-applied.png')})}
    await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/プロフィールを編集/}).click();await page.getByRole('button',{name:'マットブラック'}).click();
    await page.getByRole('button',{name:'保存',exact:true}).click();await page.locator('.member-profile-cover img[src$="matte-black.svg"]').waitFor();
    assert.deepEqual(Buffer.from(await (await bucket.get(coverKey)).arrayBuffer()),coverBytes);
    if(width===390){
      await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/プロフィールを編集/}).click();
      await page.getByLabel('背景画像を選択').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:coverBytes});
      await page.locator('.profile-preview-cover img[src^="blob:"]').evaluate(el=>el.decode());
      await page.getByRole('button',{name:'保存',exact:true}).click();
      await page.locator('.member-profile-cover img[src*="/background?"]').evaluate(el=>el.decode());
      assert.deepEqual(Buffer.from(await (await bucket.get(coverKey)).arrayBuffer()),coverBytes);
      if(output){await page.locator('.app-shell').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:resolve(output,width+'-profile-uploaded-applied.png')})}
      await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/プロフィールを編集/}).click();
      await page.getByRole('button',{name:'カスタム背景画像を削除'}).click();await page.getByRole('button',{name:'マットブラック'}).click();
      await page.getByRole('button',{name:'保存',exact:true}).click();await page.locator('.member-profile-cover img[src$="matte-black.svg"]').waitFor();
      assert.deepEqual(Buffer.from(await (await bucket.get(coverKey)).arrayBuffer()),coverBytes);
    }

    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).click();
    await page.getByRole('button',{name:/架空担当者/}).click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();
    assert.equal(await page.getByText('ステータスカード・自分のみ').count(),0);
    assert.equal(await page.locator('.profile-own-settings').count(),0);assert.equal(await page.locator('.own-profile-tools').count(),0);assert.equal(await page.locator('.member-social-profile').getByRole('button',{name:'メッセージ',exact:true}).count(),1);
    assert.equal(await page.locator('.member-social-profile .member-rank,.member-social-profile .member-plan-badge').count(),0);
    assert.equal(await page.locator('.member-social-profile').getByText(/ステータスカード|招待 [0-9]+人|オファー/).count(),0);
    await assertCompactProfile();await assertFacebookProfile('other');const otherThumb=await assertThumb('一般公開の活動ブログ','新しい仕事の取り組み');if(output){await page.screenshot({path:resolve(output,width+'-profile-other-design.png')});await otherThumb.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-profile-other-blog-thumbs.png')});}
    await page.getByRole('button',{name:'仕事の依頼',exact:true}).click();await assertThumb('Web開発で一緒に働く人を探しています','イベント運営のご相談');if(output){await page.locator('.member-requests').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,width+'-profile-other-requests.png')});}await db.prepare("UPDATE members SET facebook_url='' WHERE id='owner'").run();await page.locator('.nav-mypage').click();await page.locator('.own-profile-page .member-social-card').waitFor();await page.locator('.own-profile-page a.profile-facebook-icon').waitFor({state:'hidden'});if(width===390){await db.prepare("UPDATE members SET plan='standard',plan_period_end='2099-12-31' WHERE id='owner'").run();await page.reload();await page.locator('.nav-mypage').click();await page.locator('.member-plan-badge').getByText('有料会員',{exact:true}).waitFor();if(output)await page.screenshot({path:resolve(output,width+'-membership-paid-profile.png')});await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/会員プラン・特典/}).click();await page.getByRole('columnheader',{name:/^有料会員/}).waitFor();if(output)await page.screenshot({path:resolve(output,width+'-membership-paid-plan.png')});await db.prepare("UPDATE members SET plan='free',plan_period_end='' WHERE id='owner'").run();}console.log('PASS own/other profile design and settings');await browser.close();browser=undefined;
  }
}finally{await browser?.close();await mf.dispose();}
