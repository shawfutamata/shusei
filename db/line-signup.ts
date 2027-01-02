import { env } from 'cloudflare:workers';
import { ensureDatabase, findInviterByCode, hashMobileSecret } from './data';
import { ensureMeetings } from './meetings';
import { randomLineSecret } from '@/app/line-auth';
import { FEATURE_MATERIAL_CONSENT_VERSION,requireFeatureMaterialConsent } from '@/app/feature-material-consent';
import { LINE_DATA_CONSENT_VERSION } from '@/app/line-data-consent';
import { isMobileAppState } from '@/app/mobile-oauth';

export const LINE_SIGNUP_BROWSER_COOKIE = 'line_signup_browser';
const DRAFT_LIFETIME = 20 * 60 * 1000;
const HANDOFF_LIFETIME = 10 * 60 * 1000;
const existingEmail = 'このメールアドレスは登録済みです。ログイン画面から既存のアカウントでログインしてください。';
export const LINE_LIFF_HANDOFF_ERROR = 'LINEアプリへの引き継ぎができませんでした。新規会員登録からやり直してください。';

type SignupInput = { name: unknown; email: unknown; invite?: unknown; consent: unknown; featureMaterialConsentVersion?:unknown; lineConsent: unknown; mailConsent?: unknown; draftId?: unknown; appState?: unknown };
export type VerifiedLineSignup = { name: string; email: string; invite: string; mailConsent: boolean; consentVersion: string; consentAt: string; featureMaterialConsentVersion:string };

/** 生のIPを残さず、登録開始を小さな枠で制限する。 */
export async function allowLineSignupSubmission(ip: string, action: 'start' | 'request' | 'verify' = 'start') {
  await ensureMeetings();
  const bucket = Math.floor(Date.now() / 600000);
  const key = await hashMobileSecret(`line-signup:${action}:${ip}:${bucket}`);
  const row = await env.DB.prepare(`INSERT INTO meeting_submit_limits(id,count,expires) VALUES(?,1,?)
    ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count`).bind(key, (bucket + 1) * 600000).first<{ count: number }>();
  return !!row && row.count <= (action === 'verify' ? 30 : 8);
}

export async function startLineSignup(input: SignupInput, browserToken?: string) {
  if (input.consent !== true || input.lineConsent !== true) throw new Error('利用規約・プライバシーポリシーとLINE情報の保存・利用への同意をご確認ください。');
  requireFeatureMaterialConsent(input.featureMaterialConsentVersion);
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const invite = typeof input.invite === 'string' ? input.invite.trim().toUpperCase() : '';
  const appState = typeof input.appState === 'string' && isMobileAppState(input.appState) ? input.appState : '';
  if (input.appState !== undefined && input.appState !== '' && !appState) throw new Error('登録を最初からやり直してください。');
  if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('お名前を120文字以内で入力してください。');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error('受信できるメールアドレスを入力してください。');
  if (invite.length > 16) throw new Error('紹介リンクが無効です。');
  await ensureDatabase();
  if (await env.DB.prepare('SELECT id FROM members WHERE lower(email)=? LIMIT 1').bind(email).first()) throw new Error(existingEmail);
  if (invite && !await findInviterByCode(invite)) throw new Error('紹介リンクが無効です。');
  let draftId = crypto.randomUUID();
  let browser = randomLineSecret();
  if (input.draftId !== undefined && input.draftId !== '') {
    if (typeof input.draftId !== 'string' || !validId(input.draftId) || !validBrowser(browserToken)) throw new Error('登録を最初からやり直してください。');
    const prior = await env.DB.prepare('SELECT id FROM line_signup_drafts WHERE id=? AND browser_hash=? AND consumed_at=0 AND expires_at>?')
      .bind(input.draftId, await browserHash(browserToken!), Date.now()).first();
    if (!prior) throw new Error('登録の有効期限が切れています。最初からやり直してください。');
    draftId = input.draftId;
    browser = browserToken!;
  }
  const now = Date.now();
  const boundBrowser = await browserHash(browser);
  // 確認コードは使わない。入力と同意が揃った時点でLINE本人確認へ進める。
  const saved = await env.DB.prepare(`INSERT INTO line_signup_drafts
    (id,name,email,invite,mail_consent,consent_version,consent_at,browser_hash,code_hash,code_expires_at,expires_at,requested_at,attempts,verified_at,consumed_at,app_state,feature_material_consent_version)
    VALUES(?,?,?,?,?,?,?,?, '',0,?,?,0,?,0,?,?)
    ON CONFLICT(email) DO UPDATE SET id=excluded.id,name=excluded.name,invite=excluded.invite,mail_consent=excluded.mail_consent,
      consent_version=excluded.consent_version,consent_at=excluded.consent_at,browser_hash=excluded.browser_hash,code_hash='',
      code_expires_at=0,expires_at=excluded.expires_at,requested_at=excluded.requested_at,attempts=0,verified_at=excluded.verified_at,consumed_at=0,
      app_state=excluded.app_state,feature_material_consent_version=excluded.feature_material_consent_version
    WHERE line_signup_drafts.consumed_at=0 RETURNING id`)
    .bind(draftId, name, email, invite, input.mailConsent === true ? 1 : 0, LINE_DATA_CONSENT_VERSION, new Date(now).toISOString(), boundBrowser,
      now + DRAFT_LIFETIME, now, now, appState,FEATURE_MATERIAL_CONSENT_VERSION).first();
  if (!saved) throw new Error('登録を最初からやり直してください。');
  await env.DB.prepare('DELETE FROM line_signup_handoffs WHERE draft_id=? OR expires_at<=? OR consumed_at>0').bind(draftId, now).run();
  await env.DB.prepare('DELETE FROM line_signup_drafts WHERE expires_at<=?').bind(now).run();
  return { draftId, browserToken: browser };
}


/** browserToken省略は、既に検証されたOAuthフローを使うサーバー内コールバック専用。 */
export async function verifiedLineSignup(draftId: string, browserToken?: string): Promise<VerifiedLineSignup | null> {
  await ensureDatabase();
  if (!validId(draftId) || (browserToken !== undefined && !validBrowser(browserToken))) return null;
  const browserCondition = browserToken === undefined ? '' : ' AND browser_hash=?';
  const values: (string | number)[] = [draftId, Date.now(), LINE_DATA_CONSENT_VERSION,FEATURE_MATERIAL_CONSENT_VERSION];
  if (browserToken !== undefined) values.push(await browserHash(browserToken));
  const row = await env.DB.prepare(`SELECT name,email,invite,mail_consent AS mailConsent,consent_version AS consentVersion,consent_at AS consentAt,feature_material_consent_version AS featureMaterialConsentVersion
    FROM line_signup_drafts WHERE id=? AND expires_at>? AND verified_at>0 AND consumed_at=0 AND consent_version=? AND feature_material_consent_version=?${browserCondition}`)
    .bind(...values).first<Omit<VerifiedLineSignup, 'mailConsent'> & { mailConsent: number }>();
  return row ? { ...row, mailConsent: row.mailConsent === 1 } : null;
}

export async function issueLineSignupHandoff(draftId: string) {
  await ensureDatabase();
  if (!validId(draftId) || !await verifiedLineSignup(draftId)) throw new Error(LINE_LIFF_HANDOFF_ERROR);
  const ticket = randomLineSecret(), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM line_signup_handoffs WHERE draft_id=? OR expires_at<=?').bind(draftId, now),
    env.DB.prepare('INSERT INTO line_signup_handoffs(token_hash,draft_id,expires_at,created_at,consumed_at) VALUES(?,?,?,?,0)')
      .bind(await handoffHash(ticket), draftId, now + HANDOFF_LIFETIME, now),
  ]);
  return ticket;
}

/** Cookieの届かないLINE内ブラウザ向け。ハッシュ照合と1回消費を同時に行う。 */
export async function consumeLineSignupHandoff(ticket: string) {
  await ensureDatabase();
  if (!validHandoffTicket(ticket)) return null;
  const now = Date.now();
  const row = await env.DB.prepare(`UPDATE line_signup_handoffs SET consumed_at=?
    WHERE token_hash=? AND consumed_at=0 AND expires_at>? RETURNING draft_id AS draftId`)
    .bind(now, await handoffHash(ticket), now).first<{ draftId: string }>();
  if (!row?.draftId || !await verifiedLineSignup(row.draftId)) return null;
  return row.draftId;
}

export function lineSignupTicketFromUrl(url: URL) {
  const direct = url.searchParams.get('t') || '';
  if (validHandoffTicket(direct)) return direct;
  const state = url.searchParams.get('liff.state') || '';
  if (!state) return '';
  for (const candidate of liffStateCandidates(state)) {
    if (validHandoffTicket(candidate)) return candidate;
  }
  return '';
}

/** 登録完了前に、下書きへ預けたアプリ照合値だけを読む。Web登録は空文字。 */
export async function lineSignupAppState(draftId: string) {
  await ensureDatabase();
  if (!validId(draftId)) return '';
  const row = await env.DB.prepare('SELECT app_state AS appState FROM line_signup_drafts WHERE id=?').bind(draftId).first<{ appState: string }>();
  return row?.appState && isMobileAppState(row.appState) ? row.appState : '';
}

export function lineSignupStartPath(draftId: string) {
  return `/api/auth/line/start?signup=1&draft=${encodeURIComponent(draftId)}`;
}

export function lineLiffSignupUrl(liffId: string, ticket: string) {
  return `https://liff.line.me/${liffId}?t=${encodeURIComponent(ticket)}`;
}

export function isSafeLineSignupNext(next: string) {
  if (/^\/api\/auth\/line\/start\?signup=1&draft=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(next)) return true;
  return /^https:\/\/liff\.line\.me\/\d{8,12}-[A-Za-z0-9]+\?t=[a-f0-9]{64}$/.test(next);
}

function liffStateCandidates(state: string) {
  const values: string[] = [];
  const pushQuery = (raw: string) => {
    const query = raw.startsWith('?') ? raw.slice(1) : raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : raw;
    if (!query.includes('=')) return;
    values.push(new URLSearchParams(query).get('t') || '');
  };
  pushQuery(state);
  try { pushQuery(decodeURIComponent(state)); } catch { /* 壊れた liff.state は無視する */ }
  return values;
}

function validId(value: string) { return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value); }
function validBrowser(value?: string) { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
function validHandoffTicket(value: string) { return /^[a-f0-9]{64}$/.test(value); }
function browserHash(value: string) { return hashMobileSecret(`line-signup-browser:${value}`); }
function handoffHash(value: string) { return hashMobileSecret(`line-signup-handoff:${value}`); }
