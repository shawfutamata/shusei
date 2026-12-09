import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
const target = new URL(process.env.PREVIEW_BASE_URL ?? 'http://127.0.0.1:32752');
assert.ok(target.protocol === 'http:' && ['127.0.0.1','localhost'].includes(target.hostname), 'Isolated local dev server only');
const origin = target.origin;
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),args:['--no-sandbox']});
const ctx = await browser.newContext({viewport:{width:390,height:844}});
await ctx.grantPermissions(['clipboard-read','clipboard-write'], {origin});
await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
try {
  const page = await ctx.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  const path='/?request=fixture-chair-job';
  await page.goto(origin+path);
  await page.waitForURL('**/login/member?**');
  assert.equal(new URL(page.url()).searchParams.get('return_to'),path);
  assert.equal(await page.getByRole('dialog',{name:'案件の詳細'}).count(),0);
  await page.goto(origin+'/api/dev/signin');
  await page.getByRole('button',{name:'TASUKI',exact:true}).waitFor();
  const dir='.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
  const files=readdirSync(dir).filter(x=>x.endsWith('.sqlite')&&x!=='metadata.sqlite');
  assert.equal(files.length,1);
  const d1=new DatabaseSync(join(dir,files[0]));
  try {
    assert.ok(d1.prepare('SELECT id FROM members').all().every(x=>['local_seedy','sample-sato','sample-tanaka'].includes(x.id)));
    const future=new Date(Date.now()+7*86400_000).toISOString().slice(0,10), now=new Date().toISOString();
    const ins=d1.prepare(`INSERT OR REPLACE INTO requests (id, author_id, category, title, description, budget_label, area, deadline, status, created_at) VALUES (?, 'local_seedy','project',?,'合成テスト本文','','',?,?,?)`);
    ins.run('fixture-chair-job','架空の家具組立',future,'open',now);
    ins.run('3ae7b3cf-b3f4-4553-a743-75a5813debf1','家具の組み立て、解体承ります',future,'open',now);
    ins.run('fixture-closed-job','終了した架空の仕事',future,'closed',now);
  } finally {d1.close();}
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/recommendation-keywords')), page.goto(origin+path)]);
  const detail=page.getByRole('dialog',{name:'案件の詳細'});
  await detail.getByRole('heading',{name:'架空の家具組立'}).waitFor();
  await detail.getByRole('button',{name:'案件URLをコピー'}).click();
  await detail.getByRole('status').getByText('コピーしました').waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://tasuki.club/?request=fixture-chair-job');
  await detail.getByRole('button',{name:'閉じる'}).click();
  await detail.waitFor({state:'hidden'});
  for(const id of ['fixture-closed-job','fixture-unknown-job']) {
    await page.goto(origin+'/?request='+id);
    await page.getByText('この案件は募集を終了したか、現在は表示できません。').waitFor();
    assert.equal(await detail.count(),0);
  }
  const teaserPath='/?request=3ae7b3cf-b3f4-4553-a743-75a5813debf1';
  const visitor=await browser.newContext({viewport:{width:390,height:844}});
  try {
    const landing=await visitor.newPage();
    const response=await landing.goto(origin+teaserPath);
    assert.equal(response.status(),200);
    assert.match(response.headers()['cache-control']??'',/no-store|no-cache|private/);
    await landing.getByRole('heading',{name:'家具の組み立て・解体を1点から相談できます'}).waitFor();
    const html=await response.text();
    assert.ok(!html.includes('合成テスト本文'));
    assert.ok(!html.includes('local_seedy'));
    assert.ok(!html.includes('fixture-chair-job'));
    await landing.getByRole('link',{name:'ログインして詳細を見る'}).click();
    await landing.waitForURL('**/login/member?**');
    assert.equal(new URL(landing.url()).searchParams.get('return_to'),teaserPath);
    await page.goto(origin+teaserPath);
    await page.getByRole('dialog',{name:'案件の詳細'}).getByRole('heading',{name:'家具の組み立て、解体承ります'}).waitFor();
    const db=new DatabaseSync(join(dir,files[0]));
    try { db.prepare('UPDATE requests SET status = ? WHERE id = ?').run('closed','3ae7b3cf-b3f4-4553-a743-75a5813debf1'); }
    finally {db.close();}
    await landing.goto(origin+teaserPath);
    await landing.waitForURL('**/login/member?**');
    assert.equal(await landing.getByRole('heading',{name:'家具の組み立て・解体を1点から相談できます'}).count(),0);
  } finally {await visitor.close();}
  await page.goto(origin+'/?tab=mypage');
  await page.getByRole('heading',{name:'マイページ',exact:true}).waitFor();
  assert.equal(await detail.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: logged-out return, member deep link, close, unavailable cases and unchanged My Page');
} finally {await browser.close();}
