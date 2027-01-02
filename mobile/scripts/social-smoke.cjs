/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS harness for isolated mocked transport. */
/* Offline contract smoke test: no network calls or production sessions. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const requests = [];
const post={id:'fixture',authorId:'member',authorName:'テスト',title:'テスト',body:'本文',createdAt:'2027-01-02',shareUrl:'',visibility:'members',status:'draft',canEdit:true,following:false,liked:false,likeCount:0,commentCount:0,reactions:[]};
const feature={id:'feature',title:'特集',body:'本文',imageUrl:'',saved:false};
let response={};

const source = ts.transpileModule(fs.readFileSync(path.join(root,'src/lib/social.ts'),'utf8'), {
  compilerOptions: { target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS },
}).outputText;
const mod={exports:{}};
new Function('exports','require','module',source)(mod.exports, name => {
  if(name!=='./api') throw new Error('unexpected import: '+name);
  return { apiFetch: async (url, init) => { requests.push({url,init}); return response; } };
},mod);
const {socialApi,canSharePost,socialDate}=mod.exports;
(async()=>{
  assert.deepEqual(socialDate('2026-12-30T15:00:00Z'),{key:'2026/12/31',heading:'2026/12/31(木)',time:'00:00'});
  const base={visibility:'public',status:'published',shareUrl:'https://tasuki.club/articles/abc-123'};
  assert.equal(canSharePost(base),true);
  assert.equal(canSharePost({...base,visibility:'members'}),false);
  assert.equal(canSharePost({...base,status:'draft'}),false);
  assert.equal(canSharePost({...base,shareUrl:'https://evil.example/articles/abc'}),false);
  assert.equal(canSharePost({...base,shareUrl:'https://tasuki.club.evil.example/articles/abc'}),false);
  response={posts:[post],nextCursor:null};
  await socialApi.list({scope:'popular',q:'新年',cursor:'next'});
  assert.deepEqual(Object.fromEntries(new URL(requests.at(-1).url,'https://example.test').searchParams),{scope:'popular',limit:'20',stamps:'2',q:'新年',cursor:'next'});
  await socialApi.list({scope:'author',authorId:'A&B'});
  assert.equal(new URL(requests.at(-1).url,'https://example.test').searchParams.get('authorId'),'A&B');
  response={post,comments:[]};await socialApi.detail('A/B');assert.equal(requests.at(-1).url,'/api/social/posts?stamps=2&id=A%2FB');
  await socialApi.save({title:'テスト',body:'本文',visibility:'members',status:'draft'});
  assert.equal(JSON.parse(requests.at(-1).init.body).visibility,'members');
  response={ok:true};
  await socialApi.act({action:'react',id:'x',emoji:'🎉',reacted:true});
  assert.deepEqual(JSON.parse(requests.at(-1).init.body),{action:'react',id:'x',emoji:'🎉',reacted:true});
  await socialApi.act({action:'report',id:'x',commentId:'c',reason:'spam'});
  assert.equal(JSON.parse(requests.at(-1).init.body).commentId,'c');
  response={features:[feature]};await socialApi.features(); assert.equal(requests.at(-1).url,'/api/social/features');
  response={feature,posts:[post],members:[]};await socialApi.feature('feature'); assert.equal(requests.at(-1).url,'/api/social/features?stamps=2&id=feature');
  for(const [bad, run] of [[{ok:true},()=>socialApi.list()],[{posts:[null],nextCursor:null},()=>socialApi.list()],[{post,comments:[null]},()=>socialApi.detail('fixture')],[{post:{...post,title:3}},()=>socialApi.save({title:'a',body:'b',visibility:'members',status:'draft'})],[{ok:false},()=>socialApi.act({action:'like',id:'fixture',liked:true})],[{features:null},()=>socialApi.features()],[{feature,posts:[],members:[null]},()=>socialApi.feature('fixture')],[{ok:true},()=>socialApi.saveFeature('fixture',true)]]){response=bad;await assert.rejects(run,/応答/)}
  const tabs=fs.readFileSync(path.join(root,'src/app/(tabs)/_layout.tsx'),'utf8');
  assert.match(tabs,/name="feed"/); assert.match(tabs,/name="create" options=\{\{ href: null \}\}/);
  const menu=fs.readFileSync(path.join(root,'src/components/social-action-menu.tsx'),'utf8');
  for(const label of ['案件を投稿する','ブログを書く','案件を探す','ブログを探す','会員を探す','下書き・投稿管理'])assert.ok(menu.includes(label));
  const stamps=fs.readFileSync(path.join(root,'src/constants/social-stamps.ts'),'utf8');
  assert.match(stamps,/stamp:cat-01/);assert.match(stamps,/stamp:friends-50/);
  console.log('Native social smoke: auth transport mocked, sharing gate, API contract and 6 navigation labels passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
