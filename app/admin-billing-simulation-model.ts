export type SimAction = 'refund' | 'cancel';
export type SimCancelTiming = 'now' | 'period_end';
export type SimFixture = {
  charge: { id: 'sim_charge_01'; chargedYen: number; refundedYen: number };
  subscription: { id: 'sim_subscription_01'; monthlyYen: number; periodEnd: string; status: 'active' | 'scheduled' | 'canceled' };
};
export type SimPreview = {
  confirmationId: string; action: SimAction; target: SimFixture['charge']['id'] | SimFixture['subscription']['id'];
  amountYen: number; effectiveAt: string; before: string; after: string; impacts: string[]; expiresAt: string;
};
export type SimReceipt = {
  simulationId: string; action: SimAction; target: SimPreview['target']; when: string;
  amountYen: number; effectiveAt: string; before: string; after: string;
};
export type SimDashboard = { fixture: SimFixture; audit: SimReceipt[] };
