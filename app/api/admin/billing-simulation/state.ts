import type { SimAction, SimCancelTiming, SimDashboard, SimFixture, SimPreview, SimReceipt } from '@/app/admin-billing-simulation-model';

class SimulationError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
type Candidate = { preview: SimPreview; version: number; expires: number; timing?: SimCancelTiming; receipt?: SimReceipt };
type State = { version: number; fixture: SimFixture; audit: SimReceipt[]; previews: Map<string, Candidate> };

// 運営ごとの架空データだけを開発プロセスのメモリー内で扱う。D1やStripeへは送らない。
const operators = new Map<string, State>();
const expiryMs = 5 * 60_000;
const replayMs = 60 * 60_000;

function stateFor(actor: string): State {
  const previous = operators.get(actor);
  if (previous) return previous;
  if (operators.size >= 64) throw new SimulationError('演習の利用上限です。ローカル開発サーバーを再起動してください。', 429);
  const state: State = {
    version: 0,
    fixture: {
      charge: { id: 'sim_charge_01', chargedYen: 3_300, refundedYen: 0 },
      subscription: {
        id: 'sim_subscription_01', monthlyYen: 3_300, status: 'active',
        periodEnd: new Date(Date.now() + 28 * 24 * 60 * 60_000).toISOString(),
      },
    },
    audit: [],
    previews: new Map(),
  };
  operators.set(actor, state);
  return state;
}

export function simulationDashboard(actor: string): SimDashboard {
  const { fixture, audit } = stateFor(actor);
  return { fixture, audit };
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new SimulationError('演習の入力を確認してください。');
  return value as Record<string, unknown>;
}

function fields(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).length !== allowed.length || !Object.keys(value).every(key => allowed.includes(key))) {
    throw new SimulationError('演習の入力を確認してください。');
  }
}

const jpy = (amount: number) => `${amount.toLocaleString('ja-JP')}円`;
const statusLabel = (status: SimFixture['subscription']['status']) =>
  ({ active: '利用中', scheduled: '期間終了時に解約予定', canceled: '解約済み' })[status];

function preview(actor: string, body: Record<string, unknown>): SimPreview {
  const action: SimAction | null = body.action === 'refund' || body.action === 'cancel' ? body.action : null;
  if (!action) throw new SimulationError('演習の操作を確認してください。');
  const state = stateFor(actor);
  const now = Date.now();
  for (const [id, candidate] of state.previews) {
    if (candidate.expires <= now && (!candidate.receipt || candidate.expires + replayMs <= now)) state.previews.delete(id);
  }
  if (state.previews.size >= 80) throw new SimulationError('演習の確認が多すぎます。しばらくしてからお試しください。', 429);

  const common = { confirmationId: crypto.randomUUID(), action, expiresAt: new Date(now + expiryMs).toISOString() };
  let proposal: SimPreview;
  let timing: SimCancelTiming | undefined;
  if (action === 'refund') {
    fields(body, ['step', 'action', 'target', 'amountYen']);
    const charge = state.fixture.charge;
    const amountYen = body.amountYen;
    if (body.target !== charge.id) throw new SimulationError('架空の決済だけを選んでください。');
    if (typeof amountYen !== 'number' || !Number.isSafeInteger(amountYen) || amountYen <= 0 ||
        amountYen > charge.chargedYen - charge.refundedYen) {
      throw new SimulationError('返金額は1円以上、模擬の返金可能残額以下で入力してください。');
    }
    const total = charge.refundedYen + amountYen;
    proposal = {
      ...common, target: charge.id, amountYen, effectiveAt: new Date(now).toISOString(),
      before: `決済額 ${jpy(charge.chargedYen)}／返金済み ${jpy(charge.refundedYen)}`,
      after: `${total === charge.chargedYen ? '全額' : '一部'}返金済み（累計 ${jpy(total)}）`,
      impacts: ['架空の決済残額だけを減らします。契約や利用権は変えません。', '実際の資金移動・通知・売上変更は発生しません。'],
    };
  } else {
    fields(body, ['step', 'action', 'target', 'timing']);
    const contract = state.fixture.subscription;
    if (body.target !== contract.id) throw new SimulationError('架空の契約だけを選んでください。');
    if (body.timing !== 'now' && body.timing !== 'period_end') throw new SimulationError('解約する時期を選んでください。');
    timing = body.timing;
    if (contract.status !== 'active') throw new SimulationError('すでに模擬解約済みか、模擬解約が予約されています。', 409);
    const immediate = timing === 'now';
    proposal = {
      ...common, target: contract.id, amountYen: 0, effectiveAt: immediate ? new Date(now).toISOString() : contract.periodEnd,
      before: `利用中（月額 ${jpy(contract.monthlyYen)}）`, after: statusLabel(immediate ? 'canceled' : 'scheduled'),
      impacts: [
        immediate ? '架空の契約をすぐ終了する想定です。' : '架空の契約期間の終了まで利用を継続し、次回の更新を止める想定です。',
        '日割り・返金は模擬実行しません。実際の利用権・契約・通知は変わりません。',
      ],
    };
  }
  state.previews.set(proposal.confirmationId, { preview: proposal, version: state.version, expires: now + expiryMs, timing });
  return proposal;
}

function confirm(actor: string, body: Record<string, unknown>): { receipt: SimReceipt; replayed: boolean } {
  fields(body, ['step', 'confirmationId', 'confirm']);
  if (body.confirm !== true || typeof body.confirmationId !== 'string' ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(body.confirmationId)) {
    throw new SimulationError('内容を確認してから模擬実行してください。');
  }
  const state = stateFor(actor);
  const candidate = state.previews.get(body.confirmationId);
  if (!candidate) throw new SimulationError('確認内容が見つかりません。もう一度確認してください。', 404);
  const now = Date.now();
  if (candidate.receipt && now < candidate.expires + replayMs) return { receipt: candidate.receipt, replayed: true };
  if (candidate.expires <= now || state.version !== candidate.version) {
    throw new SimulationError('確認から時間が経過したか記録が変わりました。もう一度確認してください。', 409);
  }
  const details = candidate.preview;
  if (details.action === 'refund') {
    state.fixture.charge.refundedYen += details.amountYen;
  } else {
    state.fixture.subscription.status = candidate.timing === 'now' ? 'canceled' : 'scheduled';
  }
  state.version += 1;
  const when = new Date(now).toISOString();
  const receipt: SimReceipt = {
    simulationId: details.confirmationId, action: details.action, target: details.target, when, amountYen: details.amountYen,
    effectiveAt: details.action === 'refund' || candidate.timing === 'now' ? when : details.effectiveAt,
    before: details.before, after: details.after,
  };
  candidate.receipt = receipt;
  state.audit.unshift(receipt);
  state.audit.length = Math.min(state.audit.length, 50);
  return { receipt, replayed: false };
}

export function runSimulation(actor: string, payload: unknown) {
  const value = record(payload);
  switch (value.step) {
    case 'preview': return { preview: preview(actor, value) };
    case 'confirm': return confirm(actor, value);
    default: throw new SimulationError('演習の操作を確認してください。');
  }
}

export function safeSimulationError(error: unknown) {
  return error instanceof SimulationError ? { message: error.message, status: error.status }
    : { message: '模擬データを処理できませんでした。', status: 500 };
}
