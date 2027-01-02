import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPushRegistry } from '../mobile/src/lib/push-registration.ts';
import { createSignOut } from '../mobile/src/lib/session-actions.ts';
import ts from 'typescript';

const a='fake-A',b='fake-B',token='ExpoPushToken[FAKE_FIXTURE]';
function fixture() {
  let stored=null,offline=false,current=a;
  const subscriptions=new Map(),calls=[];
  const registry=createPushRegistry({
    read:async()=>stored,write:async value=>{stored=value},
    save:async(t,platform,owner)=>{calls.push(['save',t,owner]);if(current!==owner||offline)throw Error('fixture failure');subscriptions.set(t,owner)},
    remove:async(t,owner)=>{calls.push(['remove',t,owner]);if(current!==owner||offline)throw Error('fixture failure');if(subscriptions.get(t)===owner)subscriptions.delete(t)},
  });
  return {registry,subscriptions,calls,stored:()=>stored,setOffline:v=>{offline=v},setCurrent:v=>{current=v},setLegacy:v=>{stored=v}};
}
for(const platform of ['ios','android']) test(platform+' offline disable/logout keeps safe pending, retries only correct member, new owner never deleted',async()=>{
  const f=fixture(),r=f.registry;await r.enable(token,platform,a);
  assert.equal(await r.enabled(a),true);f.setOffline(true);
  await assert.rejects(r.disable(a));assert.equal(await r.enabled(a),false);assert.equal(await r.pending(a),true);
  let cleared=false,finished=false;
  const signOut=createSignOut({unregisterPush:()=>r.disable(a),revokeSession:async()=>{throw Error('offline')},clearToken:async()=>{cleared=true},finish:()=>{finished=true}});
  await signOut();assert.ok(cleared&&finished);assert.equal(f.subscriptions.get(token),a);
  f.setOffline(false);f.setCurrent(b);const n=f.calls.length;await r.retry(b);assert.equal(f.calls.length,n);
  await r.enable(token,platform,b);assert.equal(f.subscriptions.get(token),b);assert.equal(await r.pending(a),false);
  f.setCurrent(a);await r.retry(a);assert.equal(f.subscriptions.get(token),b);assert.equal(await r.enabled(a),false);
  assert.doesNotMatch(f.stored(),/Bearer|session-token/);
});
test('same owner recovers an offline opt-out, legacy token scoped, rotated tokens discarded only by owner',async()=>{
 const f=fixture(),r=f.registry;f.setLegacy(token);f.subscriptions.set(token,a);
 assert.equal(await r.enabled(a),true);f.setOffline(true);await assert.rejects(r.disable(a));
 assert.equal(await r.pending(a),true);f.setOffline(false);await r.retry(a);assert.equal(f.subscriptions.size,0);assert.equal(f.stored(),null);
 await r.enable(token,'ios',a);const newToken='ExpoPushToken[SECOND_FIXTURE]';await r.enable(newToken,'ios',a);assert.deepEqual([...f.subscriptions],[[newToken,a]]);
});
test('owner guard on actual POST/DELETE route rejects stale authenticated caller without database mutation; legacy clients remain compatible',async()=>{
 const source=readFileSync('app/api/mobile/push/route.ts','utf8');
 const ast=ts.createSourceFile('route.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const funcs=ast.statements.filter(n=>ts.isFunctionDeclaration(n));
 const text=funcs.map(n=>n.getText(ast).replace(/^export /,'')).join('\n');
 const code=ts.transpileModule(text+'\nreturn {POST,DELETE};',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const calls=[];
 const route=new Function('requireActiveMember','saveMobilePushToken','deleteMobilePushToken','NextResponse',code)(async()=>({user:{userId:b}}),async(...v)=>calls.push(['save',...v]),async(...v)=>calls.push(['remove',...v]),{json:(body,init)=>({body,status:init?.status??200})});
 for(const method of ['POST','DELETE']){
  assert.equal((await route[method]({json:async()=>({token,platform:'ios',ownerId:a})})).status,409);
  assert.equal(calls.length,0);
 }
 assert.equal((await route.POST({json:async()=>({token,platform:'ios'})})).status,200);
 assert.equal((await route.DELETE({json:async()=>({token,ownerId:b})})).status,200);
 assert.equal(calls.length,2);
});
test('server native and web push payloads exclude names, request titles and identifiers; routing/filtering still private',()=>{
 const source=readFileSync('db/data.ts','utf8'),ast=ts.createSourceFile('data.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 for(const name of ['sendDirectMessageNotice','sendIntroductionMessageNotice','sendMatchingPushNotifications','sendMatchingMobileNotifications']){
  const decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);
  assert.ok(decl);
  const txt=decl.getText(ast);
  assert.match(txt,/title: 'TASUKI'/);assert.match(txt,/body: 'アプリを開いてご確認ください'/);
  assert.doesNotMatch(txt,/body: request\.title|requestId: request\.id|\${senderName}|\${requestTitle}|\${encodeURIComponent\(request\.id\)}/);
 }
});
test('OAuth success latch is set only after completeSession and errors have dedicated retry/visible message',()=>{
 const src=readFileSync('mobile/src/app/index.tsx','utf8');
 assert.match(src,/completeSession\(token\)\.then\(\(\) => \{ sessionReady\.current = true/);
 assert.doesNotMatch(src,/sessionReady\.current = true;\s*await completeSession/);
 assert.match(src,/if \(!sessionReady\.current\) setMessage/);assert.match(src,/通信環境を確認して、もう一度お試しください/);
 assert.match(src,/await verifyCode\(email, code\);\s*sessionReady\.current = true/);
});

test('real Expo dispatch with fake D1/provider returns generic payload, stale receipt uses member and generation guard',async()=>{
 const source=readFileSync('db/data.ts','utf8'),ast=ts.createSourceFile('data.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='sendMatchingMobileNotifications');
 const code=ts.transpileModule(decl.getText(ast)+'\nreturn sendMatchingMobileNotifications;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const captured=[],deletes=[];
 const rows=[{token,memberId:a,updatedAt:'old-generation',notifyIndustriesJson:'["fixture"]'}];
 const env={DB:{prepare:sql=>({bind:(...args)=>({all:async()=>({results:rows}),sql,args})}),batch:async list=>{deletes.push(...list)}}};
 const run=new Function('env','parseStringArray','notifyIndustryMatches','fetch',code)(env,JSON.parse,()=>true,async(url,opts)=>{
  assert.equal(url,'https://exp.host/--/api/v2/push/send');captured.push(...JSON.parse(opts.body));return {ok:true,json:async()=>({data:[{details:{error:'DeviceNotRegistered'}}]})};
 });
 await run('other-owner',{id:'SECRET_REQUEST_ID',title:'SECRET_NAME',industryTags:['fixture']});
 assert.deepEqual(captured,[{to:token,sound:'default',title:'TASUKI',body:'アプリを開いてご確認ください'}]);
 assert.equal(deletes.length,1);
 assert.match(deletes[0].sql,/token = \? AND member_id = \? AND updated_at = \?/);assert.deepEqual(deletes[0].args,[token,a,'old-generation']);
});

test('real Web push dispatch mocked transport, all three notification classes contain no private fields', async()=>{
 const source=readFileSync('db/data.ts','utf8'),ast=ts.createSourceFile('data.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const names=['sendDirectMessageNotice','sendIntroductionMessageNotice','sendMatchingPushNotifications'];
 const decls=names.map(name=>ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).getText(ast));
 const code=ts.transpileModule(decls.join('\n')+'\nreturn {'+names.join(',')+'};',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const captured=[],deliveries=[];
 const env={VAPID_PUBLIC_KEY:'FAKE',VAPID_PRIVATE_KEY:'FAKE',DB:{prepare:()=>({bind:()=>({all:async()=>({results:[{endpoint:'https://fixture.invalid',p256dh:'FAKE',auth:'FAKE',notifyIndustriesJson:'["fixture"]'}]})})})}};
 const run=new Function('env','parseStringArray','notifyIndustryMatches','buildPushPayload','fetch',code)(env,JSON.parse,()=>true,async(payload)=>{captured.push(payload.data);return {body:new Uint8Array(1)}},async(url)=>{deliveries.push(url);return {status:201}});
 await run.sendDirectMessageNotice('fake-partner');
 await run.sendIntroductionMessageNotice('fake-partner');
 await run.sendMatchingPushNotifications('other-owner',{id:'PRIVATE_ID',title:'PRIVATE_TITLE',industryTags:['fixture']});
 assert.equal(deliveries.length,3);
 for(const fields of captured){assert.equal(fields.title,'TASUKI');assert.equal(fields.body,'アプリを開いてご確認ください');assert.equal(fields.url,'/');assert.doesNotMatch(JSON.stringify(fields),/PRIVATE|fixture/)}
});

// 100台を超える対象はExpoの公式上限ごとに分割し、失敗が後続を巻き込まない。
test('Expo dispatch splits 201 devices and continues after one rejected batch',async()=>{
 const source=readFileSync('db/data.ts','utf8'),ast=ts.createSourceFile('data.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
 const decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='sendMatchingMobileNotifications');
 const code=ts.transpileModule(decl.getText(ast)+'\nreturn sendMatchingMobileNotifications;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const rows=Array.from({length:201},(_,i)=>({token:'ExpoPushToken[FIXTURE_'+i+']',memberId:'m'+i,updatedAt:'old-generation',notifyIndustriesJson:'["fixture"]'}));
 const batches=[],deletes=[];
 const env={DB:{prepare:sql=>({bind:(...args)=>({all:async()=>({results:rows}),sql,args})}),batch:async list=>deletes.push(...list)}};
 let attempt=0; const run=new Function('env','parseStringArray','notifyIndustryMatches','fetch','console',code)(env,JSON.parse,()=>true,async(url,opts)=>{
  assert.equal(url,'https://exp.host/--/api/v2/push/send');const messages=JSON.parse(opts.body);batches.push(messages.length);attempt++;
  assert.ok(messages.length<=100);assert.doesNotMatch(JSON.stringify(messages),/SECRET/);
  if(attempt===1)return {ok:false};
  return {ok:true,json:async()=>({data:messages.map((_,i)=>i===0?{details:{error:'DeviceNotRegistered'}}:{status:'ok'})})};
 },{error(){}});
 await run('other-owner',{id:'SECRET_REQUEST_ID',title:'SECRET_NAME',industryTags:['fixture']});
 assert.deepEqual(batches,[100,100,1]);assert.equal(deletes.length,2);
 assert.deepEqual(deletes.map(v=>v.args),[[rows[100].token,rows[100].memberId,rows[100].updatedAt],[rows[200].token,rows[200].memberId,rows[200].updatedAt]]);
});
