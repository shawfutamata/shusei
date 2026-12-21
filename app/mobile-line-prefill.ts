import { env } from 'cloudflare:workers';
import { lineSignupReady } from '@/app/line-auth';
import { isMobileAppState, openMobileOAuthPayload, sealMobileOAuthPayload } from '@/app/mobile-oauth';
import { nativeRegistrationEnabled, type RegistrationBinding } from '@/app/mobile-registration';
import { consumeLineFlow, createLineFlow } from '@/db/line-accounts';
import { hashMobileSecret } from '@/db/data';

export function mobileLinePrefillReady() {
  return env.MOBILE_LINE_PREFILL_ENABLED === 'true' && nativeRegistrationEnabled() && lineSignupReady();
}

const invalidPrefill = 'LINEの表示名を確認できませんでした。手入力で登録するか、もう一度お試しください。';
const prefillPurpose = 'line-display-name-v1';
const isLineSubject = (value: unknown): value is string => typeof value === 'string' && /^U[0-9a-f]{32}$/.test(value);

async function seal(value: unknown): Promise<string> {
  const { iv, ciphertext } = await sealMobileOAuthPayload(JSON.stringify(value));
  return iv + '.' + ciphertext;
}
async function open(value: string) {
  if (value.length > 3000) throw new Error(invalidPrefill);
  const [iv, ciphertext, other] = value.split('.');
  if (!iv || !ciphertext || other !== undefined) throw new Error(invalidPrefill);
  return JSON.parse(await openMobileOAuthPayload(ciphertext, iv)) as Record<string, unknown>;
}
const exchangeBinding = (proof: string) => hashMobileSecret(`${prefillPurpose}:return:${proof}`);

/** プロフィール権限で取得した認証トークンは保存しない。確認済みの表示名とLINE IDだけを短時間保持する。 */
export async function holdLinePrefill(binding: RegistrationBinding, subject: string, displayName: string) {
  if (!isLineSubject(subject) || displayName.length > 120) throw new Error(invalidPrefill);
  const flow = await createLineFlow({
    mode: 'app_prefill_return', memberId: '', returnTo: '/', draftId: '',
    sessionHash: await seal({ purpose: prefillPurpose, subject, displayName }),
  }, 120_000, await exchangeBinding(binding.exchangeProof));
  return flow.state;
}
export async function exchangeLinePrefill(raw: unknown, proof: unknown) {
  if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw) || typeof proof !== 'string' || !isMobileAppState(proof)) throw new Error(invalidPrefill);
  const flow = await consumeLineFlow(raw, await exchangeBinding(proof), 'app_prefill_return');
  if (flow?.mode !== 'app_prefill_return') throw new Error(invalidPrefill);
  const payload = await open(flow.sessionHash).catch(() => null);
  if (payload?.purpose !== prefillPurpose || !isLineSubject(payload.subject) || typeof payload.displayName !== 'string' || payload.displayName.length > 120) throw new Error(invalidPrefill);
  // 以降の登録処理に必要なのは、最終認証と同じLINE本人か確かめる情報だけ。
  // 表示名やアクセストークンは手入力へ戻した後も登録用の引換値には含めない。
  const continuation = await seal({ purpose: prefillPurpose, subject: payload.subject, expiresAt: Date.now() + 15 * 60_000,
    channel: env.LINE_LOGIN_CHANNEL_ID, provider: env.LINE_PROVIDER_ID });
  return { displayName: payload.displayName, continuation };
}
export async function verifiedLinePrefillSubject(input: unknown) {
  if (!mobileLinePrefillReady() || typeof input !== 'string') throw new Error(invalidPrefill);
  const payload = await open(input).catch(() => null);
  if (payload?.purpose !== prefillPurpose || !isLineSubject(payload.subject) || typeof payload.expiresAt !== 'number'
    || payload.expiresAt <= Date.now() || payload.channel !== env.LINE_LOGIN_CHANNEL_ID || payload.provider !== env.LINE_PROVIDER_ID) throw new Error(invalidPrefill);
  return payload.subject;
}
