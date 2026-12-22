// Offline rendering assertions. Does not call application APIs or external services.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
for (const page of ['app/privacy/page.tsx','app/settings/line/about/page.tsx']) {
  const compiled = await build({entryPoints:[page],bundle:true,write:false,platform:'node',format:'cjs',external:['react','react/jsx-runtime'],alias:{'cloudflare:workers':resolve('tests/fixtures/cloudflare-workers-stub.mjs')},loader:{'.module.css':'empty'},jsx:'automatic'});
  const loaded={exports:{}};
  vm.runInNewContext(compiled.outputFiles[0].text,{module:loaded,exports:loaded.exports,require,TextEncoder,TextDecoder,URL,crypto,Buffer,console});
  const html=renderToStaticMarkup(React.createElement(loaded.exports.default));
  if (page.includes('privacy/page')) {
    assert.match(html,/アカウント削除は、アプリのマイページ/);
    assert.match(html,/LINE通知は現在準備中/);
    assert.match(html,/同意内容や同意日時などの記録は残ります/);
    assert.match(html,/バックアップ等の記録は同時に消去されるものではありません/);
  } else {
    assert.match(html,/退会・削除は、マイページまたは確認画面から依頼できます/);
    assert.match(html,/バックアップ等の記録は、通常の画面操作と同時には消えません/);
  }
  assert.doesNotMatch(html,/LINEのユーザーIDなど、解除の確認に使う記録は残ります/);
  assert.doesNotMatch(html,/「マイページ」からアカウントを削除すると/);
  console.log('PASS offline rendered wording:',page);
}
