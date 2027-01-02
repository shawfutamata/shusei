import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compiled=ts.transpileModule(readFileSync('mobile/src/lib/api.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
class SessionHttpError extends Error {constructor(message,status){super(message);this.status=status}}
function api(fetchMock){const exported={};new Function('exports','require','fetch',compiled)(exported,(name)=>{
 if(name==='expo-constants')return {expoConfig:{extra:{apiBaseUrl:'https://fixture.invalid'}}};
 if(name==='expo-secure-store')return {getItemAsync:async()=>'test-token'};
 if(name==='./session-actions')return {SessionHttpError};
 throw Error(name);
},fetchMock);return exported;}

test('invalid or empty HTTP 2xx response is not success; HTTP errors retain status',async()=>{
 for(const response of [()=>new Response('html',{status:200}),()=>Response.json({}),()=>Response.json(null)]){
  await assert.rejects(api(async()=>response()).apiFetch('/fixture'),/応答/);
 }
 await assert.rejects(api(async()=>Response.json({error:'ログインしてください'},{status:401})).apiFetch('/fixture'),e=>e.status===401);
 await assert.rejects(api(async()=>Response.json({requests:[],ads:[]})).boardApi.load(),/会員情報/);
 await assert.rejects(api(async()=>Response.json({threads:[]})).messageApi.list(),/メッセージ/);
 assert.deepEqual(await api(async()=>Response.json({ok:true})).apiFetch('/fixture'),{ok:true});
});

test('reads have a timeout and caller abort propagates to fetch',async()=>{
 let boardSignal,chatSignal;
 await api(async(_url,init)=>{boardSignal=init.signal;return Response.json({requests:[],ads:[],stats:{memberId:'fixture'}})}).boardApi.load();
 await api(async(_url,init)=>{chatSignal=init.signal;return Response.json({messages:[]})}).messageApi.read('fixture');
 assert.ok(boardSignal instanceof AbortSignal);assert.ok(chatSignal instanceof AbortSignal);
 const hanging=api(async(_url,init)=>new Promise((_r,reject)=>init.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})));
 await assert.rejects(hanging.apiFetch('/fixture',{},10),/通信に時間/);
 const source=new AbortController();const pending=hanging.memberApi.search({q:'a'},source.signal);setTimeout(()=>source.abort(),1);await assert.rejects(pending,/aborted/);
});

test('DM mutation responses preserve the unsent draft if status 2xx has no valid message list',async()=>{
 const malformed=api(async()=>Response.json({ok:true}));
 for(const call of [()=>malformed.messageApi.send('chat','text'),()=>malformed.messageApi.sendForm('chat',new FormData()),()=>malformed.messageApi.markRead('key'),()=>malformed.messageApi.hide('key')])await assert.rejects(call,/応答/);
 const invalid=api(async()=>Response.json({messages:[null]}));
 await assert.rejects(invalid.messageApi.send('chat','text'),/応答/);
 const valid=api(async()=>Response.json({messages:[{id:'x',body:'text',createdAt:'2027-01-02',mine:true,imageUrl:'',imageExpired:false,senderName:'fixture',senderAvatarUrl:''}]}));
 assert.equal((await valid.messageApi.send('chat','text')).messages[0].body,'text');
});
test('notification inbox rejects malformed success responses',async()=>{
 const code=ts.transpileModule(readFileSync('mobile/src/lib/follow-notifications.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 let value={ok:true};const out={};new Function('exports','require',code)(out,()=>({apiFetch:async()=>value}));
 await assert.rejects(out.followNoticeApi.load(),/応答/);
 await assert.rejects(out.followNoticeApi.change({action:'readAll'}),/応答/);
 value={requests:true,blogs:false,notices:[],unread:0};assert.deepEqual(await out.followNoticeApi.load(),value);
});
