import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const { outputFiles } = await build({
  entryPoints: ['app/api/ads/[id]/extend/route.ts'], bundle: false, write: false, format: 'cjs', platform: 'node',
});

function fixture({ mobile, campaign, extraDays = 1, blocked = false, paid=false }) {
  const calls = [];
  const capture = (name, result) => (...args) => { calls.push([name, ...args]); return result; };
  const dependencies = {
    'next/server': { NextResponse: { json: Response.json.bind(Response) } },
    '@/app/app-auth': {
      requireActiveMember: async () => blocked ? { response: Response.json({ error: 'not signed in' }, { status: 401 }) } : { user: { userId: 'owner', email: 'owner@example.test', displayName: '出稿者' } },
      getMobileBearerToken: async () => mobile ? 'synthetic' : '',
    },
    '@/app/campaign': { adsFreeNow: () => campaign, freeCampaign: { name: 'Fixture campaign' } },
    '@/app/plan-catalog': { adSlotTotalYen: (...args) => {assert.equal(args.length,2);return args[1]*350} },
    '@/app/rank-perks': { AD_MAX_DAYS_ALL: 30, adDiscountRate: () => 0 },
    '@/app/ad-options': { placementName: () => '画面上部のバナー' },
    '@/app/stripe': { adSlotConfigured: () => true, stripeClient: paid?()=>({checkout:{sessions:{create:capture('stripe checkout',{id:'synthetic-session',url:'https://fixture.invalid/checkout'})}}}):() => { throw new Error('Stripe must not run in this fixture'); } },
    '@/db/data': {
      previewAdExtend: capture('preview', { id: 'own-ad', startDate: '2026-12-22', endDate: '2026-12-24', placement: 'banner', canExtend: true, reason: '', extraDaysMax: 5, days: [] }),
      extendAdSlot: capture('extend', { endDate: '2026-12-26', extraDays }),
      getMemberRank: capture('rank', { level: 1 }),
      releaseAdExtend: capture('release'),getStripeLink:capture('stripe link',{customerId:'synthetic-customer',email:'fixture@example.test'}),saveAdSlotSession:capture('save session'),shiftDate:date=>date,
    },
  };
  const exports = {};
  const ctx = { module: { exports }, exports, require: (name) => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, console, URL, Date };
  runInNewContext(outputFiles[0].text, ctx);
  const request = new Request('https://fixture.invalid/api/ads/own-ad/extend', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ extraDays }),
  });
  return { run: () => ctx.module.exports.POST(request, { params: Promise.resolve({ id: 'own-ad' }) }), calls };
}

test('受付終了後のアプリからは延長もStripeも進めない', async () => {
  const f = fixture({ mobile: true, campaign: false });
  const response = await f.run();
  assert.equal(response.status, 403);
  assert.deepEqual(f.calls, []);
  assert.match((await response.json()).error, /延長を受け付けていません/);
});

test('無料期間中のアプリは掲載期間を延長できる', async () => {
  const f = fixture({ mobile: true, campaign: true, extraDays: 2 });
  const response = await f.run();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).free, true);
  assert.deepEqual(f.calls.map(([name]) => name), ['preview', 'extend']);
});

test('未ログインでは延長処理に入らない', async () => {
  const f = fixture({ mobile: false, campaign: true, blocked: true });
  assert.equal((await f.run()).status, 401);
  assert.deepEqual(f.calls, []);
});

test('キャンペーン終了後のWeb延長は割引なし、枠・模擬決済が同額',async()=>{const f=fixture({mobile:false,campaign:false,paid:true,extraDays:2});assert.equal((await f.run()).status,200);assert.equal(f.calls.find(x=>x[0]==='extend').at(-2),700);assert.equal(f.calls.find(x=>x[0]==='stripe checkout')[1].line_items[0].price_data.unit_amount,700);assert.ok(!f.calls.some(x=>x[0]==='rank'));});
