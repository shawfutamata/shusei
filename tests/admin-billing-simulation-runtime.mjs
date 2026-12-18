import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'tasuki-sim-billing-'));
const simulationEnv = { STRIPE_ADMIN_SIMULATION: 'on', STRIPE_SECRET_KEY: 'never-used-fixture' };
let actor = 'fake-operator-a';
let authCalls = 0;
let networkCalls = 0;
const normalFetch = globalThis.fetch;
const fixtureSymbol = Symbol.for('tasuki.billing.simulation.fixture');
globalThis[fixtureSymbol] = {
  env: simulationEnv, auth: () => { authCalls += 1; return actor ? { userId: actor } : null; },
};
globalThis.fetch = () => { networkCalls += 1; throw new Error('unexpected network'); };

async function load(dev) {
  const filename = join(dir, dev ? 'development.mjs' : 'release.mjs');
  await build({
    entryPoints: [resolve('app/api/admin/billing-simulation/route.ts')], outfile: filename,
    bundle: true, format: 'esm', platform: 'node', tsconfig: resolve('tsconfig.json'), define: { 'import.meta.env.DEV': String(dev) },
    plugins: [{
      name: 'isolated-admin-billing-simulation',
      setup(context) {
        context.onResolve({ filter: /^(cloudflare:workers|next\/server|@\/app\/admin-records-auth)$/ },
          ({ path }) => ({ path, namespace: 'simulation-fixture' }));
        context.onLoad({ filter: /.*/, namespace: 'simulation-fixture' }, ({ path }) => ({
          loader: 'js',
          contents: {
            'cloudflare:workers': "export const env = globalThis[Symbol.for('tasuki.billing.simulation.fixture')].env;",
            'next/server': 'export const NextResponse = Response;',
            '@/app/admin-records-auth': "export const getReadOnlyAdmin = globalThis[Symbol.for('tasuki.billing.simulation.fixture')].auth;",
          }[path],
        }));
      },
    }],
  });
  return await import(pathToFileURL(filename));
}

const localhost = 'http://localhost/api/admin/billing-simulation';
const req = (body, url = localhost, extra = {}) => new Request(url, body === undefined ? {} : {
  method: 'POST', headers: { 'content-type': 'application/json', ...extra }, body: JSON.stringify(body),
});
const refund = (amountYen, additional = {}) =>
  ({ step: 'preview', action: 'refund', target: 'sim_charge_01', amountYen, ...additional });
const cancel = timing => ({ step: 'preview', action: 'cancel', target: 'sim_subscription_01', timing });
const commit = (confirmationId, confirm = true) => ({ step: 'confirm', confirmationId, confirm });

try {
  const release = await load(false);
  const mock = await load(true);
  const post = async (body, status = 200) => {
    const response = await mock.POST(req(body));
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return response.json();
  };
  const get = async () => {
    const response = await mock.GET(req());
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await release.GET(req())).status, 404);
  assert.equal((await release.POST(req(refund(100)))).status, 404);
  assert.equal(authCalls, 0);
  simulationEnv.STRIPE_ADMIN_SIMULATION = 'off';
  assert.equal((await mock.GET(req())).status, 404);
  assert.equal((await mock.POST(req(refund(100)))).status, 404);
  simulationEnv.STRIPE_ADMIN_SIMULATION = 'on';
  assert.equal((await mock.GET(req(undefined, 'https://prod.example.test/'))).status, 404);
  assert.equal((await mock.POST(req(refund(100), localhost, { origin: 'https://other.example.test' }))).status, 404);
  assert.equal(authCalls, 0);
  actor = '';
  assert.equal((await mock.GET(req())).status, 404);
  assert.equal((await mock.POST(req(refund(100)))).status, 404);
  actor = 'fake-operator-a';
  assert.equal((await get()).fixture.charge.refundedYen, 0);
  await post(refund(0), 400);
  await post(refund(1.2), 400);
  await post(refund(3_301), 400);
  await post(refund(100, { target: 'ch_not_a_fixture' }), 400);
  await post(refund(100, { mode: 'live' }), 400);
  const { preview: p } = await post(refund(1_100));
  const { preview: stale } = await post(refund(300));
  assert.equal(p.amountYen, 1_100);
  assert.match(p.after, /1,100円/);
  assert.equal((await get()).fixture.charge.refundedYen, 0);
  assert.equal((await get()).audit.length, 0);
  await post(commit(p.confirmationId, false), 400);
  await post({ ...commit(p.confirmationId), amountYen: 10 }, 400);
  actor = 'fake-operator-b';
  await post(commit(p.confirmationId), 404);
  actor = 'fake-operator-a';
  const both = await Promise.all([post(commit(p.confirmationId)), post(commit(p.confirmationId))]);
  assert.deepEqual(both[0].receipt, both[1].receipt);
  assert.equal(both.filter(row => row.replayed).length, 1);
  assert.equal((await get()).fixture.charge.refundedYen, 1_100);
  assert.equal((await get()).audit.length, 1);
  await post(commit(stale.confirmationId), 409);
  await post(refund(2_201), 400);
  const { preview: partialExhausted } = await post(refund(2_200));
  await post(commit(partialExhausted.confirmationId));
  assert.equal((await get()).fixture.charge.refundedYen, 3_300);
  const { preview: end } = await post(cancel('period_end'));
  assert.equal(end.amountYen, 0);
  assert.match(end.after, /予定/);
  assert.equal((await get()).fixture.subscription.status, 'active');
  await post(commit(end.confirmationId));
  assert.equal((await get()).fixture.subscription.status, 'scheduled');
  await post(cancel('now'), 409);
  actor = 'fake-operator-b';
  assert.equal((await get()).audit.length, 0);
  const { preview: now } = await post(cancel('now'));
  const originalClock = Date.now;
  try {
    Date.now = () => originalClock() + 7 * 60_000;
    await post(commit(now.confirmationId), 409);
  } finally {
    Date.now = originalClock;
  }
  const { preview: nowAgain } = await post(cancel('now'));
  await post(commit(nowAgain.confirmationId));
  assert.equal((await get()).fixture.subscription.status, 'canceled');
  assert.equal(networkCalls, 0);
  console.log('admin billing simulation: production disabled; localhost, opt-in and admin gates; preview, expiry, tamper, race-safe replay, separate audit and zero network passed');
} finally {
  delete globalThis[fixtureSymbol];
  globalThis.fetch = normalFetch;
  rmSync(dir, { recursive: true, force: true });
}
