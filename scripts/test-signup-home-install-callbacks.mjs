// Run with node --experimental-vm-modules scripts/test-signup-home-install-callbacks.mjs.
// Real Google/LINE callback control flow, entirely mocked providers, DB and cookies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';

const marker = 'tasuki_signup_home_install';
const options = { path: '/', maxAge: 120, secure: true, sameSite: 'lax' };
const jar = (values) => ({ get: (key) => values[key] ? { value: values[key] } : undefined });
const redirect = (url) => ({
  url: String(url), values: new Map(), headers: new Headers(),
  cookies: { set(name, value, opts) { this.result.values.set(name, [value, opts]); } },
});
const common = {
  'next/server': { NextResponse: { redirect(url) {
    const result = redirect(url); result.cookies.result = result; return result;
  } } },
  '@/app/app-auth': { SESSION_COOKIE: 'synthetic-session', getSessionCookieToken: async () => '' },
  '@/app/signup-home-install': { SIGNUP_HOME_INSTALL_COOKIE: marker, signupHomeInstallCookieOptions: options },
};
async function route(relativePath, dependencies) {
  const code = ts.transpileModule(readFileSync(new URL('../' + relativePath, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true },
  }).outputText;
  const callbackModule = new SourceTextModule(code);
  await callbackModule.link((id) => {
    const exports = dependencies[id] ?? common[id];
    assert.ok(exports, 'missing fixture for ' + id);
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    });
  });
  await callbackModule.evaluate();
  return callbackModule.namespace.GET;
}
const session = { token: 'fake-token', expiresAt: '2027-01-01T00:00:00Z' };
async function google({ signup, created, oauthState = 'test' }) {
  const GET = await route('app/api/auth/google/callback/route.ts', {
    'next/headers': { cookies: async () => jar({ state: 'test', signup: signup ? '1' : '', profile: signup ? 'draft' : '' }) },
    '@/db/meetings': { meeting: async () => undefined },
    '@/db/meeting-accounts': { startMeetingAccount: async () => ({ ...session, newMemberId: created ? 'new-google' : '' }) },
    '@/db/data': {
      startMemberSessionByEmail: async () => session,
      createMobileOAuthHandoff: async () => { throw new Error('unexpected mobile handoff'); },
      revokeMobileSession: async () => undefined,
    },
    '@/app/auth-return': { memberLoginPath: () => '/login/member' },
    '@/app/mobile-oauth': {
      GOOGLE_CLIENT_COOKIE: 'client', GOOGLE_APP_STATE_COOKIE: 'app_state',
      isMobileAppState: () => false,
      redirectToMobileApp: () => { throw new Error('unexpected mobile redirect'); },
    },
    '@/app/google-auth': {
      GOOGLE_STATE_COOKIE: 'state', GOOGLE_INVITE_COOKIE: 'invite', GOOGLE_SIGNUP_COOKIE: 'signup',
      GOOGLE_RETURN_COOKIE: 'return', GOOGLE_MEETING_COOKIE: 'meeting', GOOGLE_PROFILE_COOKIE: 'profile',
      exchangeGoogleCode: async () => ({ email: 'fixture@example.test', name: 'Fixture' }),
      googleRedirectUri: () => 'https://example.test/google', safeReturnPath: () => '/',
    },
  });
  return GET(new Request(`https://example.test/google?state=${oauthState}&code=fake`));
}

async function line({ signup, reject = false }) {
  const GET = await route('app/api/auth/line/callback/route.ts', {
    'next/headers': { cookies: async () => jar({ browser: 'test' }) },
    '@/app/line-link-check': { getLineLinkCheckOwner: null, lineLinkCheckReady: null, lineLinkCheckWindow: null, LINE_LINK_CHECK_PATH: '' },
    '@/app/line-test-auth': { getLineTestOwner: null },
    '@/app/line-test-config': { lineTestReadyForMember: null },
    '@/db/line-test': { getLineTestStatus: null },
    '@/app/line-auth': {
      LINE_BROWSER_COOKIE: 'browser', LINE_SETTINGS_PATH: '/settings/line', exchangeLineCode: async () => ({ sub: 'fixture' }),
      lineLoginReady: () => true, lineSignupReady: () => true, lineRecoveryReady: () => true,
    },
    '@/app/mobile-oauth': {
      isMobileAppState: () => false,
      redirectToMobileApp: () => { throw new Error('unexpected mobile redirect'); },
      redirectToMobileAppReturnPage: () => { throw new Error('unexpected mobile redirect'); },
    },
    '@/db/line-accounts': {
      consumeLineFlow: async () => ({ mode: signup ? 'signup' : 'login', returnTo: '/', draftId: 'synthetic' }),
      registerWithLine: async () => { if (reject) throw Error('line_existing'); return { ...session, memberId: 'new-line' }; },
      loginWithLine: async () => ({ ...session, memberId: 'old-line' }),
      linkLineAccount: null, setLinePreferences: null, removeLineAccount: null,
    },
    '@/db/line-authorization': { storeLineAuthorization: null, recoverLineDeauthorization: null, requestLineDeauthorization: null },
    '@/db/line-privacy': { LINE_PRIVACY_COOKIE: 'privacy', readLinePrivacyGrant: null, removeLinePrivacyGrants: null },
    '@/db/line-signup': { LINE_SIGNUP_BROWSER_COOKIE: 'signup', lineSignupAppState: async () => '' },
    '@/db/data': {
      hashMobileSecret: null, getMobileSessionAccess: null,
      createMobileOAuthHandoff: async () => { throw new Error('unexpected mobile handoff'); },
      revokeMobileSession: async () => undefined,
    },
  });
  return GET(new Request('https://example.test/line?state=test&code=fake'));
}
for (const [label, result, expected] of [
  ['new Google', await google({ signup: true, created: true }), 'new-google'],
  ['existing Google during registration', await google({ signup: true, created: false }), null],
  ['ordinary Google login', await google({ signup: false }), null],
  ['invalid Google state', await google({ signup: true, created: true, oauthState: 'bad' }), null],
  ['new LINE', await line({ signup: true }), 'new-line'],
  ['ordinary LINE login', await line({ signup: false }), null],
  ['existing LINE registration rejection', await line({ signup: true, reject: true }), null],
]) {
  assert.deepEqual(result.values.get(marker), expected ? [expected, options] : undefined, label);
  if (expected) assert.equal(new URL(result.url).pathname, '/register/complete', label);
}
console.log('PASS: seven actual callback branches through synthetic providers; only verified new Google and LINE registrations emit the short-lived member marker.');
