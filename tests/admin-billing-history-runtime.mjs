import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Miniflare } from 'miniflare';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-admin-billing-'));
await build({
  entryPoints: [resolve('tests/admin-billing-history-worker.ts')], outfile: join(dir, 'worker.js'),
  bundle: true, format: 'esm', platform: 'node', external: ['cloudflare:workers'], tsconfig: resolve('tsconfig.json'),
  plugins: [{
    name: 'billing-no-network-fixtures',
    setup(buildContext) {
      buildContext.onResolve({ filter: /^(stripe|next\/server|@\/app\/admin-records-auth)$/ },
        ({ path }) => ({ path, namespace: 'fixture' }));
      buildContext.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
        loader: 'js',
        contents: {
          'next/server': `export const NextResponse = Response;`,
          '@/app/admin-records-auth': `import { env } from 'cloudflare:workers';
            export async function getReadOnlyAdmin() { return env.FIXTURE_ADMIN === 'true' ? { userId: 'fixture-admin' } : null; }`,
          stripe: `export default class Stripe {
            constructor(key) {
              if (key !== 'rk_test_fixture_only') throw Error('Must use restricted key');
              const audit = (input) => { if (input.customer !== 'cus_valid' || input.limit !== 20) throw Error('Unexpected query'); };
              this.customers = { retrieve: async (id) => {
                if (id !== 'cus_valid') throw Error('Unexpected target');
                return { id, metadata: { memberId: 'member-a' } };
              }};
              this.invoices = { list: async input => { audit(input); return {
                data: input.starting_after ? [{ id: 'in_older', number: null, created: 1740000000, total: 700, amount_paid: 0, status: 'open', currency: 'jpy' }]
                  : [{ id: 'in_fixture', number: 'DEMO-001', created: 1760000000, total: 1100, amount_paid: 1100,
                       status: 'paid', currency: 'jpy', hosted_invoice_url: 'fixture-private-url', customer_email: 'private@example.test' }],
                has_more: !input.starting_after,
              }; }};
              this.charges = { list: async input => { audit(input); return {
                data: [{ id: 'ch_fixture', created: 1760000000, amount: 1100, amount_captured: 1100, amount_refunded: 300,
                  refunded: false, status: 'succeeded', captured: true, currency: 'jpy', receipt_url: 'fixture-private-url',
                  billing_details: { address: { line1: 'fixture-private-address' } }, payment_method_details: { card: { last4: '9999' } } }],
                has_more: false,
              }; }};
            }
            static createFetchHttpClient() { return { fixture: true }; }
          }`,
        }[path],
      }));
    },
  }],
});

async function worker(admin, key) {
  const mf = new Miniflare({
    modules: true, modulesRoot: dir, scriptPath: join(dir, 'worker.js'),
    compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: 'isolated-admin-billing-test' },
    bindings: { FIXTURE_ADMIN: String(admin), STRIPE_ADMIN_READ_KEY: key, STRIPE_SECRET_KEY: 'fixture-not-used' },
  });
  workers.push(mf);
  await mf.dispatchFetch('https://test.example/setup');
  return (path) => mf.dispatchFetch(`https://test.example/billing/${path}`);
}
const workers = [];
try {
  const permitted = await worker(true, 'rk_test_fixture_only');
  const response = await permitted('member-a');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const text = await response.text();
  assert.doesNotMatch(text, /private-url|private@example|private-address|9999|metadata|fixture_only/);
  const data = JSON.parse(text);
  assert.equal(data.linked, true);
  assert.equal(data.invoices.next, 'in_fixture');
  assert.equal(data.invoices.rows[0].number, 'DEMO-001');
  assert.equal(data.payments.rows[0].status, 'partially_refunded');
  assert.equal(data.payments.rows[0].refunded, 300);
  const later = await (await permitted('member-a?kind=invoices&after=in_fixture')).json();
  assert.equal(later.invoices.rows[0].id, 'in_older');
  assert.equal(later.payments, null);
  assert.equal((await permitted('member-a?kind=payments&after=in_fixture')).status, 400);
  assert.equal((await permitted('member-a?after=in_fixture')).status, 400);
  assert.equal((await permitted('member-b')).status, 409, 'matching D1 ID without Stripe member matching is blocked');
  assert.equal((await permitted('member-d')).status, 409);
  assert.equal((await permitted('unknown')).status, 404);
  assert.equal((await (await permitted('member-c')).json()).linked, false);
  const unconnected = await worker(true, '');
  assert.equal((await unconnected('member-a')).status, 503, 'never falls back to the configured ordinary key');
  const ordinary = await worker(false, 'rk_test_fixture_only');
  assert.equal((await ordinary('member-a')).status, 404);
  console.log('admin Stripe billing: permission, identity binding, pagination, redaction and fail-closed checks passed (fixture only)');
} finally {
  await Promise.all(workers.map(instance => instance.dispose()));
  rmSync(dir, { recursive: true, force: true });
}
