// Exercise the actual live-ad list and render expressions with synthetic ads; no API/network.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const web=readFileSync('app/BoardClient.tsx','utf8'),mobile=readFileSync('mobile/src/app/(tabs)/index.tsx','utf8');
const fixture=[{id:'fake-a',title:'架空A',description:'テスト',memberName:'Aさん',memberCompany:'A社',imageUrl:'',industry:''},{id:'fake-b',title:'架空B',description:'テスト',memberName:'Bさん',memberCompany:'B社',imageUrl:'',industry:'IT'}];
const jsx=(code)=>ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const w=web.match(/const slides = useMemo\(\(\) => \{([\s\S]*?)\n  \}, \[bannerAds, myIndustryGroups, mounted\]\);/);assert.ok(w);
const list=new Function('bannerAds','myIndustryGroups','mounted','shuffle',jsx('function run(){'+w[1]+'}\nreturn run();'));
const rawSection=web.match(/\{slide && <section className="hero-carousel"[\s\S]*?<\/section>\}/)?.[0];assert.ok(rawSection);
const fn=new Function('exports','require','slide','slides','activeCarouselIndex','serviceName','bannerSwipe','AdBanner','openCurrentBanner','setCarouselPaused','setCarouselIndex',jsx('return ('+rawSection.slice(1,-1)+');'));
test('Web actual carousel renders zero/one/two live ads only and dots are exact; no empty block',()=>{
 for(const n of [0,1,2]){
  const ordered=list(fixture.slice(0,n),new Set(['IT']),false,x=>x);assert.equal(ordered.length,n);
  if(n===2)assert.deepEqual(ordered.map(x=>x.ad.id),['fake-b','fake-a']);
  const index=n?Math.min(5,n-1):0,slide=ordered[index];
  const element=fn({},require,slide,ordered,index,'TASUKI',{handlers:{}},({ad})=>React.createElement('span',null,ad.title),()=>{},()=>{},()=>{});
  const html=renderToStaticMarkup(element);
  assert.equal((html.match(/hero-carousel/g)||[]).length,n>0?1:0);
  assert.equal((html.match(/<button/g)||[]).length,n===2?3:n);
  assert.doesNotMatch(html,/広告を出稿できます|top-ad\.webp/);
  if(n)assert.ok(html.includes(slide.ad.title));
  if(n===2)assert.match(html,/2枚目（広告）" class="active is-ad"/);
 }
 assert.match(web,/const activeCarouselIndex = slides.length \? Math.min\(carouselIndex, slides.length - 1\) : 0/);
 assert.doesNotMatch(web,/home-ad-campaign/);assert.match(web,/nav-ads[^>]*onClick=\{openAdSettings\}/);
 assert.match(web,/trackAd\(\{ clicks: \[ad.id\] \}\);\s*setAdDetail\(ad\)/);
});
test('native actual BannerCarousel uses only live slides, tracks clicks on intended fake ad, and clamps stale index',()=>{
 const ast=ts.createSourceFile('index.tsx',mobile,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='BannerCarousel');assert.ok(decl);
 const code=jsx(decl.getText(ast)+'\nreturn BannerCarousel;');
 function walk(value,output=[]){if(Array.isArray(value)){for(const v of value)walk(v,output)}else if(value&&typeof value==='object'&&value.props){output.push(value);walk(value.props.children,output)}return output}
 for(const n of [0,1,2]){
  const effects=[],updates=[],clicks=[],scrolls=[],intervals=[];
  const component=new Function('exports','require','useWindowDimensions','useState','useRef','useEffect','ScrollView','View','Pressable','AdBannerView','styles','setInterval','clearInterval','setTimeout','clearTimeout','SecureStore','adApi',code)({},require,()=>({width:390}),()=>[5,v=>updates.push(v)],initial=>({current:initial===null?{scrollTo:x=>scrolls.push(x)}:initial}),fn=>effects.push(fn),'ScrollView','View','Pressable','AdBannerView',{dots:{},dot:{},dotOn:{}},(fn,ms)=>{intervals.push({fn,ms});return 1},()=>{},fn=>{fn();return 2},()=>{},{getItemAsync:async()=>null,setItemAsync:async()=>{}},{track:async()=>{}});
  const output=component({ads:fixture.slice(0,n),onAd:ad=>clicks.push(ad.id)});
  const nodes=walk(output),pages=nodes.filter(x=>x.type==='Pressable'&&x.props.accessibilityRole==='button'),dots=nodes.filter(x=>x.type==='Pressable'&&/枚目/.test(x.props.accessibilityLabel||''));
  assert.equal(pages.length,n);assert.equal(dots.length,n===2?2:0);
  if(!n)assert.equal(output,null);
  if(n){pages[0].props.onPress();assert.deepEqual(clicks,['fake-a']);assert.equal(nodes.find(x=>x.type==='ScrollView').props.scrollEnabled,n>1);}
  // First effect schedules rotation only with multiple ads; second clamps stale index even at zero.
  effects[0]();effects[1]();assert.equal(intervals.length,n===2?1:0);assert.equal(updates[0],n===2?1:0);
  if(n===2){assert.equal(intervals[0].ms,5000);intervals[0].fn();const next=updates[1](5);assert.equal(next,0);assert.equal(scrolls.at(-1).x,0);}
 }
 assert.doesNotMatch(mobile,/showPromo|onPromo|top-ad\.webp|この枠に広告を出稿できます/);
 assert.doesNotMatch(mobile,/styles.freeCta/);assert.match(readFileSync('mobile/src/app/(tabs)/profile.tsx','utf8'),/MemberScreen selfTab/);assert.match(readFileSync('mobile/src/app/member/[id].tsx','utf8'),/openAdSheet\(\)/);
 const tabs=readFileSync('mobile/src/app/(tabs)/_layout.tsx','utf8');assert.match(tabs,/name="ads"/);
});
