// ルート本体を実行し、認証・キャンペーン・DB・Stripeのみ架空の実装に差し替える。
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const { outputFiles } = await build({
  entryPoints: ['app/api/ads/checkout/route.ts'], bundle: false, write: false, format: 'cjs', platform: 'node',
});

function fixture({ mobile, campaign, blocked = false, paid = false }) {
  const calls = [];
  const capture = (name, result) => (...args) => { calls.push([name, ...args]); return result; };
  const noStripe = () => { throw new Error('Stripe must never be used by this fixture'); };
  const dependencies = {
    'next/server': { NextResponse: { json: Response.json.bind(Response) } },
    '@/app/app-auth': {
      requireActiveMember: async () => blocked ? { response: Response.json({ error: 'not signed in' }, { status: 401 }) } : { user: { userId: 'fixture' } },
      getMobileBearerToken: async () => mobile ? 'synthetic' : '',
    },
    '@/app/stripe': { adSlotConfigured: () => true, stripeClient: paid?()=>({checkout:{sessions:{create:capture('stripe checkout',{id:'synthetic-session',url:'https://fixture.invalid/checkout'})}}}):noStripe },
    '@/app/ad-options': { AD_MIN_DAYS: 1, DEFAULT_PLACEMENT: 'banner', isAdPlacement: value => value === 'banner', placementName:()=> 'バナー' },
    '@/app/industry-options': { industryGroups: [] },
    '@/app/plan-catalog': { adSlotTotalYen: (...args) => {assert.equal(args.length,2);return args[1]*350} },
    '@/app/campaign': { adsFreeNow: () => campaign, freeCampaign: { name: 'Fixture campaign' } },
    '@/app/rank-perks': { AD_DAYS_AHEAD_ALL: 30, AD_MAX_DAYS_ALL: 30, adDiscountRate: () => 0 },
    '@/app/ad-upload': { readAdContent: capture('readAdContent', { content: { title: 'Fixture ad' } }) },
    '@/db/data': {
      getMemberRank: capture('getMemberRank', { level: 1 }), canBuyAdSlot: () => true,
      availableAdGiftDays: capture('gift', paid?0:1), holdAdGiftDays: capture('hold', 1),
      reserveAdSlot: capture('reserve', { id: 'synthetic-ad', endDate: new Date().toISOString().slice(0, 10) }),
      activateAdSlot: capture('activate'), commitAdGiftDays: capture('gift commit'),
      shiftDate: (today) => today, getStripeLink:capture('stripe link',{customerId:'synthetic-customer',email:'fixture@example.test'}),saveAdSlotSession:capture('save session'),releaseAdSlot:async()=>undefined,
    },
  };
  const exports = {};
  const ctx = { module: { exports }, exports, require: name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, console, URL, Date };
  runInNewContext(outputFiles[0].text, ctx);
  const form = new FormData();
  form.set('startDate', new Date().toISOString().slice(0, 10));
  form.set('days', '1');
  form.set('useGift', '1');
  const request = new Request('https://fixture.invalid/api/ads/checkout', { method: 'POST', body: form });
  return { run: () => ctx.module.exports.POST(request), calls };
}

test('受付終了後のアプリからは画像処理・枠予約・決済へ進まない', async () => {
  const f = fixture({ mobile: true, campaign: false });
  const response = await f.run();
  assert.equal(response.status, 403);
  assert.deepEqual(f.calls, []);
  assert.match((await response.json()).error, /掲載を受け付けていません/);
});

test('無料受付中のアプリは既存の掲載を維持し、券を消費しない', async () => {
  const f = fixture({ mobile: true, campaign: true });
  const response = await f.run();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).free, true);
  assert.deepEqual(f.calls.map(([name]) => name), ['readAdContent', 'reserve', 'activate', 'gift commit']);
  assert.deepEqual(f.calls.find(([name]) => name === 'reserve').slice(-2), [0, 0]);
});

test('元の認証を維持し、Webの既存の券による掲載を変えない', async () => {
  const unsigned = fixture({ mobile: true, campaign: true, blocked: true });
  assert.equal((await unsigned.run()).status, 401);
  assert.deepEqual(unsigned.calls, []);
  const web = fixture({ mobile: false, campaign: false });
  assert.equal((await (await web.run()).json()).free, true);
  assert.ok(web.calls.some(([name]) => name === 'hold'));
});

test('キャンペーン終了後のWeb通常掲載は割引なし、枠・模擬決済の額が一致する',async()=>{const f=fixture({mobile:false,campaign:false,paid:true});assert.equal((await f.run()).status,200);assert.equal(f.calls.find(x=>x[0]==='reserve').at(-2),350);assert.equal(f.calls.find(x=>x[0]==='stripe checkout')[1].line_items[0].price_data.unit_amount,350);assert.ok(!f.calls.some(x=>x[0]==='getMemberRank'));});
