import type { Plan } from './entitlements';
import { levelFor,rankPerks } from './rank-perks';

// Freeze grandfathered invitation-derived features at the explicitly approved transition.
// No member records or invitation history are rewritten. The timestamp is JST 2027/1/2 22:51.
export const LEGACY_BENEFIT_CUTOFF = '2027-01-02T13:51:00.000Z';
export const paidMemberPerks=rankPerks.filter(p=>!p.webOnly);

/** Feature compatibility for older clients: 1=free,2=grandfathered Gold,3=all paid features. */
export function membershipBenefitLevel(effective:Plan,legacyInviteCount=0,admin=false){
  if(admin)return 4;
  const legacy=Math.min(3,levelFor(Math.max(0,legacyInviteCount)));
  return Math.max(effective==='standard'?3:1,legacy);
}

/** This label is a private contract description, never the temporary entitlement label. */
export function membershipLabel(contracted:Plan,admin=false){return !admin&&contracted==='standard'?'有料会員':'無料会員';}
