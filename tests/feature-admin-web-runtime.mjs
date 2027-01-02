// 本番データと外部APIを使わない、実際のビルドのレスポンシブ回帰テスト。
// npm run build の後、Playwright の Chromium が使える端末で実行する。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('.');
const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/mcAAAAASUVORK5CYII=','base64');
let externalFail=false;
const mf=new Miniflare({modulesRoot:root+'/dist/server',modules:readdirSync(root+'/dist/server',{recursive:true}).filter(p=>/\.m?js$/.test(p)).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:0).map(p=>({type:'ESModule',path:root+'/dist/server/'+p})),compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],assets:{directory:root+'/dist/client',runWorkerFirst:true},d1Databases:{DB:'feature-admin-web-isolated'},r2Buckets:['AVATARS'],bindings:{AUTH_CODE_PEPPER:'fixture-pepper',ADMIN_EMAILS:'fixture-responsive@example.test',GOOGLE_CLIENT_ID:'fake-client',GOOGLE_CLIENT_SECRET:'fake-secret'},outboundService:async req=>new URL(req.url).hostname==='oauth2.googleapis.com'?Response.json({id_token:'x.'+Buffer.from(JSON.stringify({email:'fixture-responsive@example.test',email_verified:true,name:'Fixture Member'})).toString('base64url')+'.x'}):req.url==='https://assets.studio-site.com/studio-design-asset-files/projects/nBW2pe49qv/s-880x940_v-fs_webp_7b346d43-3184-4486-be4b-13d340a618ae_small.webp'?externalFail?new Response('not found',{status:404}):new Response(fixturePng,{headers:{'content-type':'image/png'}}):new Response('blocked by layout fixture',{status:403})});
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
  for(const width of ('390').split(',').map(Number)){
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

    await page.goto(base+'/admin/social',{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'コミュニティ管理'}).waitFor();
    await page.getByLabel('タイトル',{exact:true}).fill('架空特集の下書き');
    await page.getByLabel('サブタイトル').fill('テストの副題');
    await page.getByLabel('特集カテゴリ').fill('架空の業界');
    await page.getByLabel('記事本文').fill('■ 架空の見出し\nこれは隔離された架空の特集原稿です。\n公式サイト： https://example.test/source');
    await page.getByLabel('挿入位置（本文の何行目の直後）').fill('1');
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/mcAAAAASUVORK5CYII=','base64');
    await page.getByLabel('バナー・ヒーロー画像').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:png});await page.getByAltText('特集バナー').waitFor();await page.getByLabel('本文画像をアップロード').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:png});await page.getByAltText('本文画像 1').waitFor();await page.getByLabel('画像1の説明').fill('架空の本文写真');
    assert.equal(await page.locator('option[value="wellnesslead-official-food"]').count(),1);
    assert.equal(await page.locator('option[value="crescent-official-sl8402"]').count(),1);
    await page.locator('select').filter({has:page.locator('option[value="civi-official-restaurant"]')}).selectOption('civi-official-restaurant');
    const insert=page.getByRole('button',{name:'公式公開画像を挿入'});
    assert.ok(await insert.isDisabled(),'explicit rights attestation required');
    await page.getByRole('checkbox',{name:/画像の権利者から/}).check();assert.ok(await insert.isEnabled());
    await insert.click();await page.getByAltText('本文画像 2').waitFor();await page.getByLabel('画像2の説明').fill('架空公式画像');
    assert.ok(await page.getByLabel('画像2の出典').evaluate(el=>el.readOnly),'official source cannot be replaced by arbitrary URL');
    await page.getByRole('checkbox',{name:'架空担当者 / 架空取引先'}).check();
    await page.getByRole('checkbox',{name:'新しい仕事の取り組み / 架空担当者'}).check();
    await page.getByRole('button',{name:'プレビュー（非公開）'}).click();
    const preview=page.getByRole('dialog',{name:'非公開の特集プレビュー'});
    await preview.getByText('これは隔離された架空の特集原稿です。').waitFor();await preview.getByRole('heading',{name:'架空の見出し'}).waitFor();await preview.getByRole('link',{name:'公式サイト',exact:true}).waitFor();await preview.getByAltText('架空の本文写真').waitFor();await preview.getByAltText('架空の本文写真').evaluate(img=>{if(!img.complete||!img.naturalWidth)throw Error('image did not load')});
    const externalPreview=preview.getByAltText('架空公式画像');await externalPreview.waitFor();await externalPreview.evaluate(img=>{if(!img.complete||!img.naturalWidth)throw Error('external preview did not load')});
    await preview.getByRole('link',{name:'出典を見る ↗'}).last().waitFor({state:'hidden'});
    assert.equal(await externalPreview.getAttribute('alt'),'架空公式画像','image accessibility description remains');
    if(output)await page.screenshot({path:resolve(output,'390-feature-admin-preview.png')});
    await preview.getByRole('button',{name:'プレビューを閉じる'}).click();
    await page.getByRole('button',{name:'下書き保存'}).click();
    const draft=page.locator('p').filter({hasText:'架空特集の下書き（下書き・非掲載）'});
    await draft.waitFor();
    assert.equal((await db.prepare("SELECT enabled FROM social_features WHERE title='架空特集の下書き'").first()).enabled,0);
    await draft.getByRole('button',{name:'編集'}).click();
    await page.getByRole('checkbox',{name:'掲載する',exact:true}).check();
    await page.getByRole('button',{name:'公開して保存'}).click();
    await page.getByText('架空特集の下書き（掲載中）',{exact:false}).waitFor();
    assert.equal((await db.prepare("SELECT enabled FROM social_features WHERE title='架空特集の下書き'").first()).enabled,1);const feature=(await db.prepare("SELECT id FROM social_features WHERE title='架空特集の下書き'").first());assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM social_feature_images WHERE feature_id=?').bind(feature.id).first()).n,1);await page.goto(base+'/?feature='+feature.id,{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'架空の見出し'}).waitFor();await page.getByAltText('架空の本文写真').waitFor();await page.getByRole('link',{name:'公式サイト',exact:true}).waitFor();await page.waitForLoadState('networkidle');if(await page.getByRole('button',{name:'あとで',exact:true}).isVisible())await page.getByRole('button',{name:'あとで',exact:true}).click();const aligned=await page.locator('article').first().evaluate(el=>{const xs=[el.querySelector('img[class*="featureHero"]'),el.querySelector('[class*="featureMeta"]'),el.querySelector('h1'),el.querySelector('[class*="featureLead"]'),el.querySelector('[class*="richArticle"]'),el.querySelector('figure img')];return xs.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right]})});assert.ok(aligned.every(x=>Math.abs(x[0]-aligned[0][0])<=1&&Math.abs(x[1]-aligned[0][1])<=1),'image and body alignment '+JSON.stringify(aligned));await page.getByRole('heading',{name:'架空の見出し'}).scrollIntoViewIfNeeded();if(output)await page.screenshot({path:resolve(output,'390-feature-rich-body.png')});
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM social_feature_external_images WHERE feature_id=?').bind(feature.id).first()).n,1);
    const externalMember=page.getByAltText('架空公式画像');await externalMember.waitFor();await externalMember.evaluate(img=>{if(!img.complete||!img.naturalWidth)throw Error('external member image did not load')});
    await page.getByRole('link',{name:'出典を見る ↗'}).last().waitFor({state:'hidden'});
    assert.equal(await page.getByText('架空公式画像',{exact:true}).count(),0,'external caption hidden after successful load');
    await page.getByText('架空の本文写真',{exact:true}).waitFor({state:'visible'});
    externalFail=true;await page.reload({waitUntil:'networkidle'});await page.getByRole('link',{name:'出典を見る ↗'}).last().waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.querySelector('img[alt="架空公式画像"]'));
    assert.equal(await page.getByRole('link',{name:'出典を見る ↗'}).last().getAttribute('href'),'https://is-corporation-net.co.jp/#service-rm');
    externalFail=false;await page.goto(base+'/admin/social',{waitUntil:'networkidle'});
    const existing=page.locator('p').filter({hasText:'架空特集の下書き（掲載中）'});await existing.getByRole('button',{name:'編集'}).click();
    const approval=page.getByRole('checkbox',{name:/画像を掲載する（権利者の許諾確認済み）/});
    await approval.waitFor();assert.ok(await approval.isChecked());await approval.uncheck();
    await page.getByText('画像掲載停止。出典リンクのみ表示されます。',{exact:false}).waitFor();
    await page.getByRole('button',{name:'公開して保存'}).click();await page.getByRole('status').filter({hasText:'保存しました。'}).waitFor();
    await page.goto(base+'/?feature='+feature.id,{waitUntil:'networkidle'});await page.getByRole('link',{name:'出典を見る ↗'}).last().waitFor({state:'visible'});
    assert.equal(await page.getByAltText('架空公式画像').count(),0,'withdrawal hides image entirely');
    await page.goto(base+'/admin/social',{waitUntil:'networkidle'});await page.locator('p').filter({hasText:'架空特集の下書き（掲載中）'}).getByRole('button',{name:'編集'}).click();
    await approval.waitFor();assert.equal(await approval.isChecked(),false);await approval.check();await page.getByRole('button',{name:'公開して保存'}).click();await page.getByRole('status').filter({hasText:'保存しました。'}).waitFor();
    await page.goto(base+'/?feature='+feature.id,{waitUntil:'networkidle'});await page.getByAltText('架空公式画像').waitFor();
    console.log('PASS feature admin web: draft, permission gated image, source fallback, withdrawal as link-only, explicit reapproval');
  }
}finally{await browser?.close();await mf.dispose();}
