// Links in ad DETAIL only; no actual browser navigation or external service calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {isSafeHttpUrl,splitHttpUrls,splitAdDescriptionLinks} from '../mobile/src/lib/http-url-text.ts';
import {splitHttpUrls as splitWeb} from '../app/http-url-text.ts';
const apple='https://apps.apple.com/jp/app/id6846908794',android='https://play.google.com/store/apps/details?id=jp.everycounts.memberhub&hl=ja&gl=JP';
const copy='iPhone（App Store）\n'+apple+'\nAndroid（Google Play）\n'+android;
const require=createRequire(import.meta.url);
test('both official URLs, punctuation, plain text, unsafe schemes, and linebreaks preserve exact text',()=>{
 assert.equal(copy.length,164);
 for(const split of [splitWeb,splitHttpUrls]){
  const input='（'+apple+'）\n'+android+'。 javascript:alert(1) data:text/plain,hello <script>bad</script>';
  const parts=split(input);assert.equal(parts.map(x=>x.value).join(''),input);
  assert.deepEqual(parts.filter(x=>x.kind==='url').map(x=>x.value),[apple,android]);
 }
 assert.equal(isSafeHttpUrl('javascript:alert(1)'),false);assert.equal(isSafeHttpUrl('data:text/plain,hello'),false);
});
test('actual Web LinkifiedText renders two independent safe hyperlinks and escapes text; banner stays plain',async()=>{
 const r=await build({entryPoints:['app/LinkifiedText.tsx'],bundle:true,platform:'node',format:'cjs',packages:'external',jsx:'automatic',write:false});
 const moduleResult={exports:{}};new Function('exports','module','require',r.outputFiles[0].text)(moduleResult.exports,moduleResult,require);
 const html=renderToStaticMarkup(React.createElement(moduleResult.exports.AdLinkifiedText,{text:copy+'\njavascript:alert(1) data:text/html,<script>x</script>'}));
 assert.equal((html.match(/<a\b/g)||[]).length,2);assert.ok(html.includes('href="'+apple+'"'));assert.ok(html.includes('href="'+android.replaceAll('&','&amp;')+'"'));
 assert.equal((html.match(/target="_blank"/g)||[]).length,2);assert.equal((html.match(/rel="noopener noreferrer"/g)||[]).length,2);
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('\n'));
 const source=readFileSync('app/BoardClient.tsx','utf8'),detail=source.slice(source.indexOf("{modal === 'adDetail'"),source.indexOf("{modal === 'ads'"));
 assert.match(detail,/<AdLinkifiedText text=\{adDetail.description\} \/>/);assert.doesNotMatch(readFileSync('app/AdBanner.tsx','utf8'),/LinkifiedText|<a\b/);
 assert.match(readFileSync('app/globals.css','utf8'),/\.ad-detail-body a\.need-body-link[^}]*text-decoration:underline[^}]*overflow-wrap:anywhere/);
});
test('actual mobile detail component only opens exact safe URLs after presses and retains plain text',async()=>{
 const source=readFileSync('mobile/src/app/(tabs)/index.tsx','utf8');
 const ast=ts.createSourceFile('index.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='LinkifiedAdDescription');assert.ok(decl);
 const code=ts.transpileModule(decl.getText(ast)+'\nexports.LinkifiedAdDescription=LinkifiedAdDescription;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exports={},opened=[],alerts=[];
 new Function('exports','require','Text','styles','splitAdDescriptionLinks','isSafeHttpUrl','Linking','Alert',code)(exports,require,'Text',{lead:{},adDescriptionLink:{}},splitAdDescriptionLinks,isSafeHttpUrl,{openURL:async url=>{opened.push(url)}},{alert:(...args)=>alerts.push(args)});
 const body=exports.LinkifiedAdDescription({text:copy+'\njavascript:alert(1) data:text/plain,hello'});
 const links=body.props.children.filter(x=>typeof x!=='string');assert.equal(links.length,2);assert.deepEqual(links.map(x=>x.props.children),[apple,android]);assert.deepEqual(opened,[]);
 for(const x of links){assert.equal(x.props.accessibilityRole,'link');x.props.onPress()}
 await Promise.resolve();assert.deepEqual(opened,[apple,android]);assert.deepEqual(alerts,[]);
 assert.equal(body.props.children.map(x=>typeof x==='string'?x:x.props.children).join(''),copy+'\njavascript:alert(1) data:text/plain,hello');
 assert.match(source,/<LinkifiedAdDescription text=\{ad.description\} \/>/);
 assert.doesNotMatch(readFileSync('mobile/src/components/cards.tsx','utf8'),/LinkifiedAdDescription|Linking\.openURL/);
 const fields=readFileSync('mobile/src/components/ad-sheet.tsx','utf8');
 assert.equal((fields.match(/maxLength=\{info.descriptionMax\} multiline/g)||[]).length,2);
 assert.match(fields,/multiline=\{multiline\}/);
});

test('185-character labeled store links show just the requested text and preserve ordinary links',async()=>{
 const {splitAdDescriptionLinks:splitWebAd,adDescriptionPreview:previewWeb}=await import('../app/http-url-text.ts');
 const {splitAdDescriptionLinks:splitMobileAd,adDescriptionPreview:previewMobile}=await import('../mobile/src/lib/http-url-text.ts');
 const display='iPhoneをお持ちの方\n→ アプリをダウンロード\n\nAndroidをお持ちの方\n→ アプリをダウンロード';
 const markdown='iPhoneをお持ちの方\n→ [アプリをダウンロード]('+apple+')\n\nAndroidをお持ちの方\n→ [アプリをダウンロード]('+android+')';
 assert.equal(markdown.length,185);assert.ok(markdown.length<=200);
 for(const [split,preview] of [[splitWebAd,previewWeb],[splitMobileAd,previewMobile]]){
   assert.equal(preview(markdown),display);
   const links=split(markdown).filter(p=>p.kind==='url');
   assert.deepEqual(links,[{kind:'url',value:apple,label:'アプリをダウンロード'},{kind:'url',value:android,label:'アプリをダウンロード'}]);
   assert.equal(preview(copy),copy);assert.equal(preview('普通の文章'), '普通の文章');
   for(const bad of ['[クリック](javascript:alert(1))','[クリック](data:text/html,<script>x</script>)','[クリック](https://)','[クリック](https://example.com/a b)','[クリック](https://example.com/"bad")']){
     assert.equal(split(bad).filter(x=>x.kind==='url').length,0,bad);
     assert.equal(preview(bad),bad);
   }
   assert.deepEqual(split('（[資料](https://example.com/Rust_(language))）。'),[
    {kind:'text',value:'（'},{kind:'url',value:'https://example.com/Rust_(language)',label:'資料'},{kind:'text',value:'）。'}
   ]);
 }
 const r=await build({entryPoints:['app/LinkifiedText.tsx'],bundle:true,platform:'node',format:'cjs',packages:'external',jsx:'automatic',write:false});
 const moduleResult={exports:{}};new Function('exports','module','require',r.outputFiles[0].text)(moduleResult.exports,moduleResult,require);
 const html=renderToStaticMarkup(React.createElement(moduleResult.exports.AdLinkifiedText,{text:markdown}));
 assert.equal((html.match(/<a\b/g)||[]).length,2);assert.equal((html.match(/>アプリをダウンロード<\/a>/g)||[]).length,2);
 assert.ok(html.includes('href="'+apple+'"'));assert.ok(html.includes('href="'+android.replaceAll('&','&amp;')+'"'));
 assert.doesNotMatch(html,/>(?:https?:\/\/|\[アプリ)/);assert.ok(html.includes('\n\nAndroid'));
 const plain=renderToStaticMarkup(React.createElement(moduleResult.exports.default,{text:markdown}));
 assert.match(plain,/>https:\/\//,'general request linkification remains unchanged');
 const source=readFileSync('mobile/src/app/(tabs)/index.tsx','utf8');
 const ast=ts.createSourceFile('index.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),decl=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='LinkifiedAdDescription');assert.ok(decl);
 const code=ts.transpileModule(decl.getText(ast)+'\nexports.LinkifiedAdDescription=LinkifiedAdDescription;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exports={},opened=[];
 new Function('exports','require','Text','styles','splitAdDescriptionLinks','isSafeHttpUrl','Linking','Alert',code)(exports,require,'Text',{lead:{},adDescriptionLink:{}},splitMobileAd,isSafeHttpUrl,{openURL:async url=>{opened.push(url)}},{alert:()=>{}});
 const node=exports.LinkifiedAdDescription({text:markdown}),parts=node.props.children,links=parts.filter(x=>typeof x!=='string');
 assert.deepEqual(links.map(x=>x.props.children),['アプリをダウンロード','アプリをダウンロード']);
 assert.equal(parts.map(x=>typeof x==='string'?x:x.props.children).join(''),display);
 assert.deepEqual(opened,[]);links.forEach(x=>x.props.onPress());await Promise.resolve();assert.deepEqual(opened,[apple,android]);
 // All ad previews are plain (non-nested) labels. Edit form keeps the full original source.
 assert.match(readFileSync('app/AdBanner.tsx','utf8'),/adDescriptionPreview\(ad.description\)/);
 assert.match(readFileSync('app/BoardClient.tsx','utf8'),/adDescriptionPreview\(ad.description\)/);
 assert.match(readFileSync('mobile/src/components/cards.tsx','utf8'),/adDescriptionPreview\(description\)/);
 assert.match(readFileSync('mobile/src/app/search.tsx','utf8'),/adDescriptionPreview\(ad.description\)/);
});

test('plain OS store pair is backwards-compatible in storage and label-only for new ad renderers',async()=>{
 const plain='iPhoneをお持ちの方\n→ '+apple+'\n\nAndroidをお持ちの方\n→ '+android;
 const display='iPhoneをお持ちの方\n→ アプリをダウンロード\n\nAndroidをお持ちの方\n→ アプリをダウンロード';
 assert.ok(plain.length<=200);
 const expected=[{kind:'url',value:apple,label:'アプリをダウンロード'},{kind:'url',value:android,label:'アプリをダウンロード'}];
 for(const path of ['../app/http-url-text.ts','../mobile/src/lib/http-url-text.ts']){
  const {splitAdDescriptionLinks:split,adDescriptionPreview:preview}=await import(path);
  assert.equal(preview(plain),display);
  assert.deepEqual(split(plain).filter(p=>p.kind==='url'),expected);
  assert.equal(preview(copy),copy);
  assert.equal(preview(plain.replaceAll('\n','\r\n')),display.replaceAll('\n','\r\n'));
  for(const bad of [
   'iPhoneをお持ちの方\n→ '+android,
   'Androidをお持ちの方\n→ '+apple,
   'iPhoneをお持ちの方\n→ https://apps.apple.com.evil.example/jp/app/id123',
   'Androidをお持ちの方\n→ https://play.google.com@evil.example/store/apps/details?id=jp.test.app',
   'Androidをお持ちの方\n→ https://play.google.com:444/store/apps/details?id=jp.test.app',
   'Androidをお持ちの方\n→ https://play.google.com/store/apps/details?url=https://example.com',
   'iPhoneをお持ちの方\n→ https://apps.apple.com/jp/app/not-an-id',
   'iPhoneをお持ちの方\n→ '+apple+' その他文章',
   'iPhoneをお持ちの方\n→ http://apps.apple.com/jp/app/id123',
   '無関係\n→ '+apple,
   'iPhoneをお持ちの方\n'+apple,
  ]) assert.equal(preview(bad),bad,bad);
 }
 const r=await build({entryPoints:['app/LinkifiedText.tsx'],bundle:true,platform:'node',format:'cjs',packages:'external',jsx:'automatic',write:false});
 const result={exports:{}};new Function('exports','module','require',r.outputFiles[0].text)(result.exports,result,require);
 const html=renderToStaticMarkup(React.createElement(result.exports.AdLinkifiedText,{text:plain}));
 assert.equal((html.match(/>アプリをダウンロード<\/a>/g)||[]).length,2);
 assert.ok(html.includes('href="'+apple+'"'));assert.ok(html.includes('href="'+android.replaceAll('&','&amp;')+'"'));
 assert.doesNotMatch(html,/>https:\/\//);
 assert.match(renderToStaticMarkup(React.createElement(result.exports.default,{text:plain})),/>https:\/\//);
});
