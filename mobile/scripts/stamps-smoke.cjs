/* eslint-disable @typescript-eslint/no-require-imports -- Offline Node CommonJS fixture, no network. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),calls=[];
function evaluate(file,requireFn){const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const mod={exports:{}};new Function('exports','require','module',source)(mod.exports,requireFn,mod);return mod.exports;}
const a=evaluate(path.join(root,'src/constants/social-stamps.ts'),()=>{throw Error('unexpected dependency')});
const b=evaluate(path.join(root,'../app/social-stamps.ts'),()=>{throw Error('unexpected dependency')});
assert.equal(a.socialStamps.length,74);assert.deepEqual(a.socialStamps,b.socialStamps);
assert.equal(a.socialStamps[0],'stamp:cat-01');assert.equal(a.socialStamps[24],'stamp:friends-01');assert.equal(a.socialStamps[73],'stamp:friends-50');
assert.equal(a.socialStamps.filter(x=>x.startsWith('stamp:cat-')).length,24);
for(const id of a.socialStamps){for(const still of [true,false]){const image=fs.readFileSync(path.join(root,'../public',a.socialStampPath(id,still)));assert.ok(still?image.subarray(1,4).toString()==='PNG':image.subarray(0,3).toString()==='GIF'&&image.length<=300000)}}
assert.equal(a.socialStampPath('stamp:friends-51'),'');assert.equal(a.socialStampPath('https://evil.invalid/x.gif'),'');
const {socialApi}=evaluate(path.join(root,'src/lib/social.ts'),()=>({apiFetch:async(url,init)=>{calls.push({url,init});return url.includes('features?')?{feature:{id:'a',title:'特集',body:'本文',imageUrl:'',saved:false},posts:[],members:[]}:url.includes('&id=')?{post:{id:'a',authorId:'a',authorName:'テスト',title:'題',body:'本文',createdAt:'2027-01-02',visibility:'members',status:'published',canEdit:true,following:false,liked:false,likeCount:0,commentCount:0,shareUrl:'',reactions:[]},comments:[]}:init?.method==='POST'?{ok:true}:{posts:[],nextCursor:null}}}));
(async()=>{await socialApi.list();assert.match(calls.at(-1).url,/stamps=2/);await socialApi.detail('a');assert.match(calls.at(-1).url,/stamps=2/);await socialApi.feature('a');assert.match(calls.at(-1).url,/stamps=2/);for(const emoji of [a.socialStamps[0],a.socialStamps[24],a.socialStamps[73]]){await socialApi.act({action:'react',id:'fixture',emoji,reacted:true});assert.equal(JSON.parse(calls.at(-1).init.body).emoji,emoji);await socialApi.act({action:'react',id:'fixture',emoji,reacted:false});assert.equal(JSON.parse(calls.at(-1).init.body).reacted,false)}
console.log('PASS native 74 stamp catalog, all static/GIF signatures, new API version, send/remove mocked');})().catch(e=>{console.error(e);process.exitCode=1;});
