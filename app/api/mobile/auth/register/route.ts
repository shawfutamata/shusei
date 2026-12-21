import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { lineSignupReady } from '@/app/line-auth';
import { nativeRegistrationEnabled, registrationBinding, sealRegistrationBinding } from '@/app/mobile-registration';
import { exchangeLinePrefill, mobileLinePrefillReady, verifiedLinePrefillSubject } from '@/app/mobile-line-prefill';
import { createLineFlow } from '@/db/line-accounts';
import { allowLineSignupSubmission, requestLineSignup, verifiedLineSignup, verifyLineSignup } from '@/db/line-signup';
import { createDirectSignupDraft, requestNativeEmailSignup, verifyNativeEmailSignup } from '@/db/meeting-accounts';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const deny = (error: string, status = 400) => NextResponse.json({ error }, { status, headers });

function emailSignupReady() { return Boolean(env.RESEND_API_KEY && env.AUTH_FROM_EMAIL && env.AUTH_CODE_PEPPER); }

export function GET() {
  const enabled = nativeRegistrationEnabled();
  return NextResponse.json({ google: enabled && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.AUTH_CODE_PEPPER), line: enabled && lineSignupReady(), email: enabled && emailSignupReady(), linePrefill: enabled && mobileLinePrefillReady() }, { headers });
}

export async function POST(request: Request) {
  // ネイティブには Origin がない。Webからは同一オリジンのみ。Cookieや既存セッションは認証に使わない。
  if (!nativeRegistrationEnabled()) return deny('アプリ版の新規登録は現在ご利用いただけません。', 503);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return deny('送信元を確認してください。', 403);
  try {
    const body = await boundedJson(request);
    const ip = request.headers.get('cf-connecting-ip') || 'local';
    if (body.action === 'google' || body.action === 'line-request' || body.action === 'email-request') {
      if (body.consent !== true || body.adult !== true) return deny('20歳以上であることと利用規約への同意を確認してください。');
    }
    if (body.action === 'google') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.AUTH_CODE_PEPPER) return deny('Googleでの登録は現在ご利用いただけません。', 503);
      const binding = registrationBinding(body.appState, body.exchangeProof);
      if (!binding) return deny('アプリから登録をやり直してください。');
      if (!await allowLineSignupSubmission('mobile-google:' + ip, 'request')) return deny('少し待ってからもう一度お試しください。', 429);
      const draft = await createDirectSignupDraft({ consent: true, authProvider: 'google', invite: body.invite }, await sealRegistrationBinding(binding));
      return NextResponse.json({ draft }, { headers });
    }
    if (body.action === 'email-request' || body.action === 'email-verify') {
      if (!emailSignupReady()) return deny('メールでの新規登録は現在ご利用いただけません。', 503);
      if (!await allowLineSignupSubmission('mobile-email:' + ip, body.action === 'email-request' ? 'request' : 'verify')) return deny('操作が集中しています。10分ほど待ってから再試行してください。', 429);
      if (body.action === 'email-request') return NextResponse.json(await requestNativeEmailSignup(body), { headers });
      if (typeof body.email !== 'string' || typeof body.draftId !== 'string' || typeof body.code !== 'string') return deny('メールアドレスと6桁のコードを確認してください。');
      const session = await verifyNativeEmailSignup(body.email, body.draftId, body.code);
      return NextResponse.json({ token: session.token, expiresAt: session.expiresAt }, { headers });
    }
    if (body.action === 'line-prefill-start' || body.action === 'line-prefill-exchange') {
      if (!mobileLinePrefillReady()) return deny('LINEの表示名は現在読み込めません。手入力をご利用ください。', 503);
      if (!await allowLineSignupSubmission('mobile-line-prefill:' + ip, body.action === 'line-prefill-start' ? 'request' : 'verify')) return deny('少し待ってからもう一度お試しください。', 429);
      if (body.action === 'line-prefill-exchange') return NextResponse.json(await exchangeLinePrefill(body.code, body.exchangeProof), { headers });
      const binding = registrationBinding(body.appState, body.exchangeProof);
      if (!binding || body.consent !== true || body.adult !== true || body.profileConsent !== true) return deny('利用規約、20歳以上の確認、LINEの表示名を読み込むことへの同意をご確認ください。');
      const flow = await createLineFlow({ mode: 'app_prefill_start', memberId: '', sessionHash: JSON.stringify(await sealRegistrationBinding(binding)), returnTo: '/', draftId: '' }, 60_000);
      return NextResponse.json({ start: flow.state + '.' + flow.browser }, { headers });
    }
    if (body.action !== 'line-request' && body.action !== 'line-verify' && body.action !== 'line-start') return deny('登録操作を確認してください。');
    if (!lineSignupReady()) return deny('LINE登録は現在ご利用いただけません。', 503);
    if (!await allowLineSignupSubmission(ip, body.action === 'line-request' ? 'request' : 'verify')) return deny('操作が集中しています。10分ほど待ってから再試行してください。', 429);
    const draftId = typeof body.draftId === 'string' ? body.draftId : '';
    const browser = typeof body.browserToken === 'string' ? body.browserToken : '';
    if (body.action === 'line-request') {
      const result = await requestLineSignup({ name: body.name, email: body.email, invite: body.invite, consent: body.consent, lineConsent: body.lineConsent, mailConsent: body.mailConsent, ...(draftId ? { draftId } : {}) }, browser);
      return NextResponse.json(result, { headers });
    }
    const binding = registrationBinding(body.appState, body.exchangeProof);
    if (!binding) return deny('アプリから登録をやり直してください。');
    const prefill = body.prefill === undefined ? null : body.prefill;
    if (prefill !== null) {
      if (body.finishConfirmed !== true) return deny('お名前とメールを確認してから登録を確定してください。');
      await verifiedLinePrefillSubject(prefill);
    }
    if (body.action === 'line-verify') await verifyLineSignup(draftId, browser, typeof body.code === 'string' ? body.code : '');
    if (!await verifiedLineSignup(draftId, browser)) return deny('メールの確認がまだ完了していないか、期限が切れています。');
    // システム認証ブラウザへ移るための1分・1回限りの受け渡し。メールやトークン、アプリ内照合値はURLには出さない。
    const flow = await createLineFlow({ mode: 'app_signup_start', memberId: '', sessionHash: JSON.stringify({ ...await sealRegistrationBinding(binding), ...(prefill !== null ? { prefill } : {}) }), returnTo: '/', draftId }, 60_000);
    return NextResponse.json({ start: flow.state + '.' + flow.browser }, { headers });
  } catch (error) {
    return deny(error instanceof Error ? error.message : '登録できませんでした。');
  }
}

async function boundedJson(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Error('入力形式を確認してください。');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('入力を確認してください。');
  const decoder = new TextDecoder();
  let size = 0, text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) { await reader.cancel(); throw new Error('入力が長すぎます。'); }
    text += decoder.decode(value, { stream: true });
  }
  let body: unknown;
  try { body = JSON.parse(text + decoder.decode()); } catch { throw new Error('入力を確認してください。'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('入力を確認してください。');
  return body as Record<string, unknown>;
}
