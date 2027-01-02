// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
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
  for(const width of (process.env.SOCIAL_WIDTHS??'390,1440').split(',').map(Number)){
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process']});

    const ctx=await browser.newContext({viewport:{width,height:900},locale:'ja-JP',reducedMotion:'reduce',isMobile:width<=430,hasTouch:width<=430});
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
    await page.locator('.nav-home').click();
    await page.getByRole('button',{name:/地域の企業活動/}).waitFor();
    await page.waitForFunction(()=>document.querySelector('[aria-label="2枚目の特集を表示"]')?.getAttribute('aria-pressed')==='true');
    const peeks=await page.getByRole('button',{name:/新しい取り組み/}).evaluate(el=>{const rail=el.parentElement.getBoundingClientRect(),a=el.previousElementSibling.getBoundingClientRect(),b=el.nextElementSibling.getBoundingClientRect();return {left:a.right-rail.left,right:rail.right-b.left};});assert.ok(peeks.left>2&&peeks.right>2,JSON.stringify(peeks));
    assert.equal(await page.getByRole('button',{name:/広告掲載は完全無料/}).count(),0);
    const geometry=await page.getByRole('button',{name:/地域の企業活動/}).evaluate(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height,scroll:el.parentElement.scrollWidth,view:el.parentElement.clientWidth}));
    assert.ok(geometry.w<=312&&geometry.w>=290&&geometry.h===184&&geometry.scroll>geometry.view,JSON.stringify(geometry));
    if(output)await page.screenshot({path:resolve(output,`${width}-home.png`)});
    await page.getByRole('button',{name:/地域の企業活動/}).click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();await page.getByText('架空の特集記事本文',{exact:true}).waitFor();await page.getByRole('button',{name:'保存',exact:true}).click();await page.getByRole('button',{name:'保存済み',exact:true}).waitFor();if(output)await page.screenshot({path:resolve(output,`${width}-feature.png`)});await page.getByRole('button',{name:'保存済み',exact:true}).click();await page.getByRole('button',{name:'保存',exact:true}).waitFor();
    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();assert.equal(await page.getByRole('button',{name:'＋ ブログを書く',exact:true}).count(),0);if(output)await page.screenshot({path:resolve(output,`${width}-feed-start.png`)});
    await page.getByRole('button',{name:'人気',exact:true}).click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();
    await page.getByRole('button',{name:'検索',exact:true}).click();await page.getByRole('textbox',{name:'ブログを検索'}).fill('一般公開');await page.getByRole('button',{name:'検索',exact:true}).last().click();await page.getByRole('heading',{name:'一般公開の活動ブログ'}).waitFor();
    await page.getByRole('heading',{name:'一般公開の活動ブログ'}).click();await page.getByRole('heading',{name:'記事を共有'}).waitFor();assert.equal(await page.getByRole('link',{name:'Facebook'}).count(),1);assert.equal(await page.getByRole('link',{name:'LINE'}).count(),1);assert.equal(await page.getByRole('link',{name:'X',exact:true}).count(),1);
    await page.getByRole('button',{name:'絵文字を追加'}).click();assert.equal(await page.getByRole('button',{name:'投稿・検索メニューを開く'}).isVisible(),false);await page.getByRole('button',{name:'ねこスタンプ ありがとうを送る'}).click();await page.getByRole('button',{name:/ねこスタンプ ありがとう 1件/}).waitFor();await page.getByRole('button',{name:/ねこスタンプ ありがとう 1件/}).click();await page.getByRole('button',{name:'絵文字を追加'}).click();await page.getByRole('button',{name:'👏を送る'}).scrollIntoViewIfNeeded();if(output)await page.screenshot({path:resolve(output,`${width}-emoji.png`)});await page.getByRole('button',{name:'👏を送る'}).click();await page.getByRole('button',{name:/👏 1件/}).waitFor();
    await page.getByRole('button',{name:'＋ フォロー'}).click();await page.getByRole('button',{name:'フォロー中',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'コメントを書く'}).fill('架空コメント');await page.getByRole('button',{name:'コメントを投稿'}).click();await page.getByText('架空コメント',{exact:true}).waitFor();
    await page.locator('.nav-feed').click();await page.getByRole('button',{name:'フォロー中',exact:true}).click();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).waitFor();await page.getByRole('heading',{name:'新しい仕事の取り組み'}).click();await page.getByRole('heading',{name:'コメント'}).waitFor();assert.equal(await page.getByRole('heading',{name:'記事を共有'}).count(),0);
    await page.getByRole('button',{name:/架空担当者/}).click();await page.getByRole('group',{name:'企業プロフィールの表示'}).getByRole('button',{name:'ブログ',exact:true}).click();await page.getByRole('button',{name:/新しい仕事の取り組み/}).waitFor();await page.getByRole('button',{name:'仕事の依頼',exact:true}).click();await page.getByRole('button',{name:/Web開発で一緒に働く人/}).waitFor();await page.locator('.modal-back').click();
    assert.deepEqual(await page.locator('.bottom-nav small').allTextContents(),['ホーム','ブログ','メッセージ','プロフィール']);
    await db.prepare("INSERT OR IGNORE INTO follow_notices(member_id,author_id,kind,subject_id,created_at) VALUES('owner','other','blog','11111111-1111-4111-8111-111111111111',?)").bind(now).run();
    await page.locator('.nav-mypage').click();await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/^通知/}).click();await page.getByText('フォロー中の会員の新着投稿',{exact:true}).waitFor();await page.getByRole('button',{name:/架空担当者さんがブログを投稿しました/}).waitFor();
    if(output)await page.screenshot({path:resolve(output,`${width}-notifications.png`)});
    await page.getByRole('button',{name:/架空担当者さんがブログを投稿しました/}).click();await page.getByRole('heading',{name:'新しい仕事の取り組み',exact:true}).waitFor();
    await page.locator('.nav-mypage').click();await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/^通知/}).click();await page.getByRole('button',{name:'通知設定',exact:true}).click();await page.getByRole('checkbox',{name:'新着ブログ',exact:true}).waitFor();await page.getByRole('checkbox',{name:'新着ブログ',exact:true}).uncheck();await page.waitForFunction(()=>!document.querySelector('.notice-switches input:nth-of-type(1)')?.disabled);await page.getByRole('checkbox',{name:'新着ブログ',exact:true}).check();
    await page.locator('.nav-mypage').click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();assert.equal(await page.getByRole('button',{name:/プロフィールを編集/}).count(),0);await page.locator('.profile-own-settings').click();await page.getByRole('button',{name:/プロフィールを編集/}).click();await page.getByRole('heading',{name:'背景画像',exact:true}).waitFor();await page.getByRole('button',{name:'星空'}).click();await page.getByRole('button',{name:'オレンジ'}).click();const profileImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/mcAAAAASUVORK5CYII=','base64');assert.equal(await page.getByLabel('カバー画像を選択').count(),0);await page.getByLabel('背景画像を選択').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:profileImage});await page.getByRole('button',{name:'カスタム背景画像を削除'}).waitFor();if(output)await page.screenshot({path:resolve(output,`${width}-profile-design.png`)});await page.getByRole('button',{name:'保存',exact:true}).click();await page.getByRole('group',{name:'企業プロフィールの表示'}).waitFor();if(output)await page.screenshot({path:resolve(output,`${width}-profile.png`)});await page.locator('.modal-back').click();await page.locator('.nav-messages').click();await page.getByRole('button',{name:'架空担当者さんとの会話',exact:true}).waitFor();const dmGap=await page.evaluate(()=>document.querySelector('.dm-filter').getBoundingClientRect().top-document.querySelector('.dm-search').getBoundingClientRect().bottom);assert.ok(dmGap>=12,'DM検索・タブ余白 '+dmGap);await page.getByRole('button',{name:'未読',exact:true}).click();assert.equal(await page.getByRole('button',{name:'未読',exact:true}).getAttribute('aria-pressed'),'true');await page.getByRole('button',{name:'すべて',exact:true}).click();await page.getByRole('textbox',{name:'メッセージを検索'}).fill('ありませんZZ');await page.getByText('該当するメッセージはありません。',{exact:true}).waitFor();await page.getByRole('textbox',{name:'メッセージを検索'}).fill('架空');await page.getByRole('button',{name:'架空担当者さんとの会話',exact:true}).waitFor();if(output)await page.screenshot({path:resolve(output,`${width}-dm.png`)});await page.getByRole('button',{name:'架空担当者さんとの会話',exact:true}).click();await page.getByText('架空のメッセージ 最新文',{exact:true}).last().waitFor();await page.locator('.modal-back').click();await page.locator('.nav-feed').click();
    assert.equal((await page.locator('.nav-post').textContent())?.trim(),'');await page.getByRole('button',{name:'投稿・検索メニューを開く'}).click();assert.equal((await page.locator('.nav-post').textContent())?.trim(),'');const menu=page.getByRole('group',{name:'アクションメニュー'});const menuSizes=await menu.evaluate(el=>[...el.querySelectorAll('button > span')].map(s=>{const r=s.getBoundingClientRect();return [r.width,r.height,r.right]}));const closeSize=await page.locator('.nav-post').evaluate(el=>{const r=el.getBoundingClientRect();return [r.width,r.height,r.right]});assert.equal(menuSizes.length,6);for(const size of menuSizes){assert.ok(size.every((v,i)=>Math.abs(v-closeSize[i])<1),JSON.stringify({size,closeSize}));}for(const label of ['案件を投稿する','ブログを書く','案件を探す','ブログを探す','会員を探す','下書き・投稿管理'])assert.equal(await menu.getByRole('button',{name:label,exact:true}).count(),1);
    if(output)await page.screenshot({path:resolve(output,`${width}-menu.png`)});
    await menu.getByRole('button',{name:'ブログを書く'}).click();assert.equal(await page.getByRole('radio',{name:'会員限定（初期設定）'}).isChecked(),true);await page.getByRole('textbox',{name:'タイトル'}).fill(`テスト下書き ${width}`);await page.getByRole('textbox',{name:'本文'}).fill('架空の下書き');const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/mcAAAAASUVORK5CYII=','base64');await page.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:process.env.SOCIAL_FIXTURE_IMAGE?readFileSync(process.env.SOCIAL_FIXTURE_IMAGE):png});await page.getByAltText('投稿する写真のプレビュー').waitFor();await page.getByRole('button',{name:'下書き保存'}).click();await page.getByRole('heading',{name:`テスト下書き ${width}`}).waitFor();await page.getByRole('heading',{name:`テスト下書き ${width}`}).click();await page.getByRole('button',{name:'公開する',exact:true}).click();await page.getByRole('heading',{name:`テスト下書き ${width}`}).waitFor();await page.getByRole('heading',{name:'コメント'}).waitFor();assert.equal(await page.getByRole('heading',{name:'記事を共有'}).count(),0);
    await page.getByRole('button',{name:'投稿・検索メニューを開く'}).click();await menu.getByRole('button',{name:'案件を投稿する'}).click();await page.getByRole('heading',{name:'こんな人を探しています'}).waitFor();await page.locator('.modal-back').click();
    await page.getByRole('button',{name:'投稿・検索メニューを開く'}).click();await menu.getByRole('button',{name:'会員を探す'}).click();await page.getByRole('heading',{name:'人を探す',exact:true}).waitFor();
    await page.locator('.nav-feed').click();await page.getByRole('heading',{name:'フィード',exact:true}).waitFor();
    if(output)await page.screenshot({path:resolve(output,`${width}-feed.png`)});
    console.log('PASS social web',width);await browser.close();browser=undefined;
    // 次の端末で同じfixtureの初期状態から確認する。
    await db.prepare('DELETE FROM profile_designs').run();await db.prepare('DELETE FROM follow_notices').run();await db.prepare('UPDATE members SET follow_notify_blogs=1,follow_notify_requests=1').run();await db.prepare('DELETE FROM social_reactions').run();await db.prepare('DELETE FROM social_comments').run();await db.prepare('DELETE FROM social_follows').run();await db.prepare("DELETE FROM social_posts WHERE author_id='owner'").run();
  }
} finally {await browser?.close();await mf.dispose()}
