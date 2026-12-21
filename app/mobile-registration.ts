import { env } from 'cloudflare:workers';
import { isMobileAppState, openMobileOAuthPayload, sealMobileOAuthPayload } from '@/app/mobile-oauth';
import { signupDraft } from '@/db/meeting-accounts';

export function nativeRegistrationEnabled() { return env.MOBILE_REGISTRATION_ENABLED === 'true'; }

export type RegistrationBinding = { appState: string; exchangeProof: string };

export function registrationBinding(appState: unknown, exchangeProof: unknown): RegistrationBinding | null {
  if (typeof appState !== 'string' || typeof exchangeProof !== 'string' || !isMobileAppState(appState) || !isMobileAppState(exchangeProof) || appState === exchangeProof) return null;
  return { appState, exchangeProof };
}

export function registrationDraftId(id: string) {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
}

export type SealedRegistrationBinding = { appState: string; iv: string; ciphertext: string };

export async function sealRegistrationBinding(binding: RegistrationBinding): Promise<SealedRegistrationBinding> {
  return { appState: binding.appState, ...await sealMobileOAuthPayload(binding.exchangeProof) };
}

export async function openRegistrationBinding(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const { appState, iv, ciphertext } = value as Partial<SealedRegistrationBinding>;
  if (typeof appState !== 'string' || typeof iv !== 'string' || typeof ciphertext !== 'string') return null;
  try { return registrationBinding(appState, await openMobileOAuthPayload(ciphertext, iv)); }
  catch { return null; }
}

export async function readDirectSignupDraft(id: string) {
  if (!registrationDraftId(id)) return null;
  const draft = await signupDraft('direct', id);
  if (!draft) return null;
  const profile = JSON.parse(draft.profile) as { nativeRegistration?: SealedRegistrationBinding };
  return { draft, nativeState: profile.nativeRegistration?.appState, native: Boolean(profile.nativeRegistration) };
}

export async function readLineRegistrationBinding(value: string) {
  if (!value) return null;
  try { return await openRegistrationBinding(JSON.parse(value)); }
  catch { return null; }
}
