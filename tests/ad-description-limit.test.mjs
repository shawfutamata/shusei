// Regression guard for one server-provided 200-character limit shared by Web and mobile.
// No network calls or production data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const built=await build({entryPoints:['app/ad-upload.ts'],bundle:true,platform:'node',format:'cjs',write:false});
const moduleResult={exports:{}};new Function('exports','module','require',built.outputFiles[0].text)(moduleResult.exports,moduleResult,require);
const {readAdContent}=moduleResult.exports;
const basic='https://play.google.com/store/apps/details?id=jp.everycounts.memberhub';
const direct=basic+'&hl=ja&gl=JP';
const planned='iPhone（App Store）\nhttps://apps.apple.com/jp/app/id6846908794\nAndroid（Google Play）\n'+direct;
const exact=planned+'あ'.repeat(200-planned.length);
function form(description,title='テスト広告',link=direct){const f=new FormData();f.set('title',title);f.set('description',description);f.set('linkUrl',link);return f}
test('ad parser preserves 70/82-character official store URLs, planned copy and exactly 200 UTF-16 chars',async()=>{
 assert.equal(basic.length,70);assert.equal(direct.length,82);assert.equal(exact.length,200);
 for(const desc of [basic,direct,planned,exact,'旧'.repeat(60),'']){
  const result=await readAdContent(form(desc));assert.equal(result.content.description,desc);assert.equal(result.content.linkUrl,direct);
 }
});
test('multipart CRLF is counted as a single newline, even at 200 characters',async()=>{
 const multiline='あ'.repeat(194)+'\nい\nう\nえ';
 assert.equal(multiline.length,200);
 const sent=form(multiline); const req=new Request('https://fixture.invalid',{method:'POST',body:sent});
 const result=await readAdContent(await req.formData()); assert.equal(result.content.description,multiline);
 const tooLong=new Request('https://fixture.invalid',{method:'POST',body:form(multiline+'あ')});
 assert.equal((await readAdContent(await tooLong.formData())).error,'説明文は200文字までです。');
});
test('ad parser rejects 201 characters and keeps existing title/link behavior',async()=>{
 assert.equal((await readAdContent(form(exact+'あ'))).error,'説明文は200文字までです。');
 assert.equal((await readAdContent(form(exact,'題'.repeat(31)))).error,'タイトルは30文字までです。');
 assert.equal((await readAdContent(form(exact,'題'.repeat(30)))).content.title.length,30);
});
test('real Web create/edit AdFields renders dynamic 200, title30, separate URL200; mobile and detail stay shared/full',()=>{
 const web=readFileSync('app/BoardClient.tsx','utf8'),f=ts.createSourceFile('BoardClient.tsx',web,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const decl=f.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='AdFields');assert.ok(decl);
 const compiled=ts.transpileModule(decl.getText(f)+'\nexports.AdFields=AdFields;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exp={};new Function('exports','require',compiled)(exp,require);
 const markup=renderToStaticMarkup(React.createElement(exp.AdFields,{offer:{titleMax:30,descriptionMax:200},draft:{title:'テスト',description:planned,linkUrl:direct},onChange(){},onImage(){},imageName:'',keepImage:true}));
 assert.match(markup,/説明文 <small>200文字以内<\/small>/);
 assert.match(markup,/maxlength="30"/i);assert.equal((markup.match(/maxlength="200"/gi)||[]).length,2);
 assert.ok(markup.includes(planned.replaceAll('&','&amp;')));assert.match(markup,/<textarea[^>]*maxlength="200"/i);assert.ok(markup.includes(direct.replaceAll('&','&amp;')));
 assert.equal((web.match(/<AdFields\b/g)||[]).length,2);
 const mobile=readFileSync('mobile/src/components/ad-sheet.tsx','utf8');
 assert.equal((mobile.match(/maxLength=\{info.descriptionMax\}/g)||[]).length,2);
 assert.equal((mobile.match(/maxLength=\{info.titleMax\}/g)||[]).length,2);
 assert.match(mobile,/maxLength=\{maxLength\}/);assert.match(mobile,/body\.append\('description', description\.trim\(\)\)/);
 const css=readFileSync('app/globals.css','utf8');
 assert.match(css,/\.ad-banner-copy span\s*\{[^}]*-webkit-line-clamp:2/);
 assert.match(css,/\.ad-detail-body\s*\{[^}]*overflow-wrap:anywhere/);
 assert.match(web,/<p className="ad-detail-body"><AdLinkifiedText text=\{adDetail.description\} \/><\/p>/);
 const detail=readFileSync('mobile/src/app/(tabs)/index.tsx','utf8');
 assert.match(detail,/<LinkifiedAdDescription text=\{ad.description\} \/>/);
 const cards=readFileSync('mobile/src/components/cards.tsx','utf8');
 assert.match(cards,/numberOfLines=\{2\}>\{adDescriptionPreview\(description\)\}/);
});
