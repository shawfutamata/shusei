import { Miniflare } from 'miniflare';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = mkdtempSync(join(tmpdir(), 'tasuki-admin-legacy-audit-'));
await build({ entryPoints: [resolve('tests/admin-legacy-audit-worker.ts')], outfile: join(root, 'worker.js'),
  bundle: true, format: 'esm', platform: 'node', external: ['cloudflare:workers'], tsconfig: resolve('tsconfig.json'),
  define: { 'import.meta.env.DEV': 'false' }, loader: { '.sql': 'text' },
  plugins: [{ name: 'legacy-audit-fixtures', setup(b) {
    b.onResolve({ filter: /^next\/server$/ }, () => ({ path: 'response', namespace: 'synthetic' }));
    b.onLoad({ filter: /.*/, namespace: 'synthetic' }, () => ({ contents: 'export const NextResponse = Response;', loader: 'js' }));
    b.onResolve({ filter: /app-auth$/ }, () => ({ path: resolve('tests/fixtures/meeting-platform-auth.ts') }));
  } }],
});
let attempted = 0;
const mf = new Miniflare({ modules: true, modulesRoot: root, scriptPath: join(root, 'worker.js'), compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'], d1Databases: { DB: 'legacy-audit-synthetic' },
  bindings: { ADMIN_EMAILS: 'platform@example.com', BACKUP_TOKEN: 'fixture-backup-token-only', LINE_NOTIFICATIONS_ENABLED: 'false' },
  outboundService: () => { attempted += 1; return new Response('outbound explicitly forbidden in this test', { status: 418 }); },
});
try {
  const res = await (await mf.getWorker()).fetch('https://test.example');
  const result = await res.json();
  assert.equal(res.status, 200, JSON.stringify(result));
  assert.equal(result.pass, true);
  assert.equal(attempted, 0);
  console.log(`legacy admin audit: ${result.checks.length} checks passed; no outbound traffic`);
} finally {
  await mf.dispose();
  rmSync(root, { recursive: true, force: true });
}
