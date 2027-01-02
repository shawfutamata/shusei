import { env } from 'cloudflare:workers';
import { ensureDatabase, hashMobileSecret } from './data';
import { decryptLineToken, encryptLineToken } from './line-token-crypto';
import { randomLineSecret, type LineIdentity } from '@/app/line-auth';
import { isMobileAppState } from '@/app/mobile-oauth';
import { registerWithLine } from './line-accounts';
import { startLineSignup } from './line-signup';

export const LINE_LOGIN_SIGNUP_COOKIE = 'line_login_signup';
export const LINE_LOGIN_SIGNUP_MAX_AGE = 20 * 60;
const PENDING_LIFETIME = LINE_LOGIN_SIGNUP_MAX_AGE * 1000;
export const LINE_LOGIN_SIGNUP_EXPIRED = 'LINE認証の有効期限が切れました。もう一度LINEでログインしてください。';

export type LineLoginSignupPending = { subject: string; appState: string };

export function lineLoginSignupCookieOptions(maxAge = LINE_LOGIN_SIGNUP_MAX_AGE) {
  return { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/', maxAge };
}

/** Cookieの照合値は改ざんできないよう署名し、平文のLINE IDは載せない。 */
export async function createLineLoginSignupPending(identity: LineIdentity, appState = '') {
  await ensureDatabase();
  if (!/^U[0-9a-f]{32}$/.test(identity.sub)) throw new Error('line_failed');
  if (!Number.isSafeInteger(identity.expiresIn) || identity.expiresIn <= 0 || identity.expiresIn > 31 * 86400) throw new Error('line_failed');
  const boundState = appState && isMobileAppState(appState) ? appState : '';
  if (appState && !boundState) throw new Error('line_failed');
  const ticket = randomLineSecret(), now = Date.now();
  const tokenHash = await pendingHash(ticket);
  const sealed = await encryptLineToken(identity.accessToken, pendingBinding(tokenHash, identity.sub));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM line_login_signup_pending WHERE expires_at<=? OR consumed_at>0').bind(now),
    env.DB.prepare(`INSERT INTO line_login_signup_pending
      (token_hash,subject,ciphertext,iv,key_version,expires_in,expires_at,created_at,consumed_at,app_state)
      VALUES(?,?,?,?,?,?,?,?,0,?)`)
      .bind(tokenHash, identity.sub, sealed.ciphertext, sealed.iv, sealed.keyVersion, identity.expiresIn, now + PENDING_LIFETIME, now, boundState),
  ]);
  return { cookie: await signPendingTicket(ticket), subject: identity.sub, appState: boundState };
}

export async function readLineLoginSignupPending(cookieValue: string | undefined): Promise<LineLoginSignupPending | null> {
  const row = await loadPending(cookieValue);
  return row ? { subject: row.subject, appState: row.appState } : null;
}

export async function completeLineLoginSignup(cookieValue: string | undefined, input: {
  name: unknown; email: unknown; invite?: unknown; consent: unknown; featureMaterialConsentVersion?:unknown; lineConsent: unknown; mailConsent?: unknown;
}) {
  const pending = await loadPending(cookieValue);
  if (!pending) throw new Error(LINE_LOGIN_SIGNUP_EXPIRED);
  if (await env.DB.prepare('SELECT member_id FROM line_accounts WHERE provider_id=? AND line_user_id=?').bind(env.LINE_PROVIDER_ID, pending.subject).first()) {
    await consumePending(pending.tokenHash);
    throw new Error('このLINEはすでに登録されています。ログイン画面からLINEでログインしてください。');
  }
  const accessToken = await decryptLineToken(
    { ciphertext: pending.ciphertext, iv: pending.iv, keyVersion: pending.keyVersion },
    pendingBinding(pending.tokenHash, pending.subject),
  );
  const draft = await startLineSignup({
    name: input.name, email: input.email, invite: input.invite, consent: input.consent, featureMaterialConsentVersion: input.featureMaterialConsentVersion,
    lineConsent: input.lineConsent, mailConsent: input.mailConsent, appState: pending.appState,
  });
  try {
    const session = await registerWithLine({ sub: pending.subject, accessToken, expiresIn: pending.expiresIn }, draft.draftId);
    await consumePending(pending.tokenHash);
    return { session, appState: pending.appState };
  } catch (error) {
    await env.DB.prepare('DELETE FROM line_signup_drafts WHERE id=? AND consumed_at=0').bind(draft.draftId).run();
    throw error;
  }
}

async function loadPending(cookieValue: string | undefined) {
  await ensureDatabase();
  const ticket = await verifiedTicket(cookieValue);
  if (!ticket) return null;
  const tokenHash = await pendingHash(ticket);
  const row = await env.DB.prepare(`SELECT token_hash AS tokenHash, subject, ciphertext, iv, key_version AS keyVersion,
      expires_in AS expiresIn, app_state AS appState
    FROM line_login_signup_pending WHERE token_hash=? AND consumed_at=0 AND expires_at>?`)
    .bind(tokenHash, Date.now()).first<{
      tokenHash: string; subject: string; ciphertext: string; iv: string; keyVersion: string; expiresIn: number; appState: string;
    }>();
  if (!row || !/^U[0-9a-f]{32}$/.test(row.subject) || !Number.isSafeInteger(row.expiresIn) || row.expiresIn <= 0) return null;
  return { ...row, appState: row.appState && isMobileAppState(row.appState) ? row.appState : '' };
}

async function consumePending(tokenHash: string) {
  await env.DB.prepare('UPDATE line_login_signup_pending SET consumed_at=?, ciphertext=?, iv=? WHERE token_hash=? AND consumed_at=0')
    .bind(Date.now(), '', '', tokenHash).run();
}

function pendingBinding(tokenHash: string, subject: string) {
  return { memberId: `pending:${tokenHash}`, providerId: env.LINE_PROVIDER_ID, channelId: env.LINE_LOGIN_CHANNEL_ID, subject };
}

async function signPendingTicket(ticket: string) {
  return `${ticket}.${await pendingHash(`cookie:${ticket}`)}`;
}

async function verifiedTicket(cookieValue: string | undefined) {
  if (typeof cookieValue !== 'string') return '';
  let raw = cookieValue;
  try { raw = decodeURIComponent(cookieValue); } catch { raw = cookieValue; }
  const [ticket, signature, extra] = raw.split('.');
  if (extra !== undefined || !/^[0-9a-f]{64}$/.test(ticket || '') || !/^[0-9a-f]{64}$/.test(signature || '')) return '';
  const expected = await pendingHash(`cookie:${ticket}`);
  if (signature.length !== expected.length) return '';
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? ticket : '';
}

function pendingHash(value: string) {
  return hashMobileSecret(`line-login-signup:${value}`);
}
