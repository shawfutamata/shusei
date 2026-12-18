import { Miniflare } from 'miniflare';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-member-request-preferences-'));
await build({
  entryPoints: [resolve('tests/member-request-preferences-worker.ts')],
  outfile: join(dir, 'worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:workers'],
  tsconfig: resolve('tsconfig.json'),
  loader: { '.sql': 'text' },
  define: { 'import.meta.env.DEV': 'false' },
  plugins: [{
    name: 'member-request-preferences-fixtures',
    setup(b) {
      b.onResolve({ filter: /^next\/server$/ }, () => ({ path: 'next-response', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: `export class NextResponse extends Response { static json(body, init = {}) { return new Response(JSON.stringify(body), { status: init.status ?? 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } }); } }`,
        loader: 'js',
      }));
      b.onResolve({ filter: /app-auth$/ }, () => ({ path: 'auth-proxy', namespace: 'fixture-auth' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture-auth' }, () => ({
        contents: `export { getAppAccess } from './tests/fixtures/meeting-platform-auth.ts'; export { getMobileBearerToken } from './tests/member-request-preferences-worker.ts';`,
        loader: 'js', resolveDir: process.cwd(),
      }));
    },
  }],
});

try {
  for (const enabled of [false, true]) {
    const mf = new Miniflare({
      modules: true, modulesRoot: dir, scriptPath: join(dir, 'worker.js'),
      compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
      d1Databases: { DB: 'member-request-preferences-test' }, r2Buckets: ['AVATARS'],
      bindings: { ADMIN_EMAILS: 'platform@example.com', AUTH_CODE_PEPPER: 'fixture-only-not-a-real-secret',
        ...(enabled ? { REQUEST_PREFERENCES_SYNC_ENABLED: '1' } : {}) },
    });
    try {
      const worker = await mf.getWorker();
      const response = await worker.fetch('https://test.example/');
      const text = await response.text();
      assert.equal(response.status, 200, text);
      const result = JSON.parse(text);
      assert.ok(result.checks.length >= (enabled ? 21 : 5));
      console.log(`member preferences (flag ${enabled ? 'on' : 'off'}): ${result.checks.length} checks passed`);
    } finally { await mf.dispose(); }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
