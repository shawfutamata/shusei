import { Miniflare } from 'miniflare';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-ad-edit-extend-'));
await build({
  entryPoints: [resolve('tests/ad-edit-extend-worker.ts')],
  outfile: join(dir, 'worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:workers'],
  tsconfig: resolve('tsconfig.json'),
  define: { 'import.meta.env.DEV': 'false' },
  plugins: [{
    name: 'ad-edit-extend-fixtures',
    setup(b) {
      b.onResolve({ filter: /^next\/server$/ }, () => ({ path: 'next-response', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: `export class NextResponse extends Response { static json(body, init = {}) { return new Response(JSON.stringify(body), { status: init.status ?? 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } }); } }`,
        loader: 'js',
      }));
    },
  }],
});

const mf = new Miniflare({
  modules: true,
  modulesRoot: dir,
  scriptPath: join(dir, 'worker.js'),
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: { DB: 'ad-edit-extend-test' },
  r2Buckets: ['AVATARS'],
});

try {
  const worker = await mf.getWorker();
  const response = await worker.fetch('https://test.example/');
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(result.pass, true);
  console.log(`ad edit extend: ${result.checks.length} checks passed`);
} finally {
  await mf.dispose();
  rmSync(dir, { recursive: true, force: true });
}
