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
