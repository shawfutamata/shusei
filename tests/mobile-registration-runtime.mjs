// D1とOAuth／確認メールをすべて隔離。本番データ、LINE通知、実メールを使わない。
import { Miniflare } from 'miniflare';
import { Response } from 'undici';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('.');
const modulesRoot = root + '/dist/server';
const modules = readdirSync(modulesRoot, { recursive: true }).filter(path => /\.m?js$/.test(path))
  .sort((a, b) => a === 'index.js' ? -1 : b === 'index.js' ? 1 : 0)
  .map(path => ({ type: 'ESModule', path: modulesRoot + '/' + path }));
const bindings = {
  MOBILE_REGISTRATION_ENABLED: 'true', MOBILE_LINE_PREFILL_ENABLED: 'true', AUTH_CODE_PEPPER: 'isolated-mobile-registration',
  GOOGLE_CLIENT_ID: 'fixture-google', GOOGLE_CLIENT_SECRET: 'fixture-google-secret',
  LINE_DATA_POLICY_READY: 'true', LINE_LOGIN_ENABLED: 'true', LINE_SIGNUP_ENABLED: 'true',
  LINE_LOGIN_CHANNEL_ID: 'fixture-line', LINE_LOGIN_CHANNEL_SECRET: 'fixture-line-secret',
  LINE_PROVIDER_ID: 'fixture-provider', LINE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  LINE_TOKEN_KEY_VERSION: 'v1', RESEND_API_KEY: 'fixture-resend', AUTH_FROM_EMAIL: 'fixture@example.invalid',
};
const fixtures = {
  email: 'newgoogle@example.invalid',
  verified: true,
  google: 0,
  line: 0,
  mails: [],
  nonce: '',
  challenge: '',
  sub: 'U' + 'b'.repeat(32),
  idProfile: false,
  verifiedScope: 'openid',
};
const nativeRequest = '/api/mobile/auth/register';
const exchangeRequest = '/api/mobile/auth/oauth-exchange';
const state = 'a'.repeat(43);
const proof = 'b'.repeat(43);
const makeWorker = (name, options = {}) => new Miniflare({
  modulesRoot, modules, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
  assets: { directory: root + '/dist/client', runWorkerFirst: true }, d1Databases: { DB: name },
  r2Buckets: ['AVATARS'], bindings: { ...bindings, ...options },
  async outboundService(request) {
    const url = new URL(request.url);
    if (url.hostname === 'oauth2.googleapis.com') {
      fixtures.google++;
      const form = new URLSearchParams(await request.text());
      assert.equal(new URL(form.get('redirect_uri')).pathname, '/api/auth/google/callback');
      return Response.json({ id_token: 'x.' + Buffer.from(JSON.stringify({ email: fixtures.email, email_verified: fixtures.verified, name: '架空の会員' })).toString('base64url') + '.x' });
    }
    if (url.hostname === 'api.resend.com' && url.pathname === '/emails') {
      fixtures.mails.push(await request.json());
      return Response.json({});
    }
    assert.equal(url.hostname, 'api.line.me', 'その他の外部通信は禁止');
    if (url.pathname.endsWith('/token')) {
      fixtures.line++;
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('redirect_uri'), 'https://tasuki.club/api/auth/line/callback');
      assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'), fixtures.challenge);
      return Response.json({ id_token: 'fixture-line-id-token', access_token: 'fixture-line-access-token', expires_in: 3600 });
    }
    if (url.pathname.endsWith('/verify') && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      assert.equal(form.get('nonce'), fixtures.nonce);
      return Response.json({ iss: 'https://access.line.me', aud: bindings.LINE_LOGIN_CHANNEL_ID, sub: fixtures.sub, nonce: fixtures.nonce, exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...(fixtures.idProfile ? { name: 'LINEの候補名', email: 'discard@example.invalid', picture: 'https://discard.example.invalid/photo' } : {}) });
    }
    if (url.pathname.endsWith('/verify')) return Response.json({ client_id: bindings.LINE_LOGIN_CHANNEL_ID, expires_in: 3600, scope: fixtures.verifiedScope });
    if (url.pathname.endsWith('/userinfo')) return Response.json({ sub: fixtures.sub });
    throw new Error('未定義のLINE試験経路 ' + url.pathname);
  },
});
const location = response => new URL(response.headers.get('location'));
const cookies = response => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
const fixture = async mf => {
  const worker = await mf.getWorker(), base = (await mf.ready).origin, db = await mf.getD1Database('DB');
  const get = (path, header = {}) => worker.fetch(base + path, { headers: header, redirect: 'manual' });
  const post = (path, body, header = {}) => worker.fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': 'native-reg-fixture', ...header },
    body: typeof body === 'string' ? body : JSON.stringify(body), redirect: 'manual',
  });
  const member = email => db.prepare('SELECT * FROM members WHERE email=?').bind(email).first();
  const native = body => post(nativeRequest, body);
  return { base, db, get, post, native, member };
};
async function googleBack(get, start, code = 'provider-code') {
  return get('/api/auth/google/callback?state=' + location(start).searchParams.get('state') + (code ? '&code=' + code : ''), { cookie: cookies(start) });
}
async function lineBack(get, start, code = 'provider-code') {
  const authorize = location(start);
  assert.equal(authorize.origin, 'https://access.line.me');
  fixtures.challenge = authorize.searchParams.get('code_challenge');
  fixtures.nonce = authorize.searchParams.get('nonce');
  return get('/api/auth/line/callback?state=' + authorize.searchParams.get('state') + (code ? '&code=' + code : ''), { cookie: cookies(start) });
}
async function exchange(post, get, response, email, appState = state, exchangeProof = proof) {
  const back = location(response);
  assert.equal(response.status, 303);
  assert.equal(back.origin, 'null');
  assert.equal(back.href.startsWith('memberhub://auth?'), true);
  assert.equal(back.searchParams.get('state'), appState);
  assert.equal(back.href.includes(exchangeProof), false, 'アプリ専用照合値をdeep linkに含めない');
  assert.ok(!response.headers.getSetCookie().some(header => header.startsWith('member_session=')));
  const code = back.searchParams.get('code');
  assert.ok(code);
  assert.equal((await post(exchangeRequest, { code, state: appState })).status, 400);
  const session = await post(exchangeRequest, { code, state: exchangeProof });
  assert.equal(session.status, 200, await session.clone().text());
  const body = await session.json();
  assert.equal(body.user.email, email);
  assert.equal((await post(exchangeRequest, { code, state: exchangeProof })).status, 400);
  const account = await get('/api/mobile/auth/session', { authorization: 'Bearer ' + body.token });
  assert.equal(account.status, 200);
  return account.json();
}

const ga = '/api/auth/google/start';
const la = '/api/auth/line/start';
const googleInput = { action: 'google', consent: true, adult: true, appState: state, exchangeProof: proof };
const mf = makeWorker('isolated-app-registration');
try {
  const { base, db, get, post, native, member } = await fixture(mf);
  assert.deepEqual(await (await get(nativeRequest)).json(), { google: true, line: true, email: true, linePrefill: true });
  for (const form of [{ consent: false }, { adult: false }, { appState: proof }, { exchangeProof: 'short' }]) {
    assert.equal((await native({ ...googleInput, ...form })).status, 400);
  }
  assert.equal((await post(nativeRequest, googleInput, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await post(nativeRequest, googleInput, { 'content-type': 'text/plain' })).status, 400);
  assert.equal((await native(' '.repeat(4097))).status, 400);
  assert.equal(fixtures.google, 0);
  const first = await native(googleInput);
  assert.equal(first.status, 200, await first.clone().text());
  const draft = (await first.json()).draft;
  assert.equal(await member(fixtures.email), null, '下書きだけでは会員を作らない');
  const savedDraft = await db.prepare('SELECT profile FROM meeting_signup_drafts WHERE id=?').bind(draft).first();
  assert.ok(!savedDraft.profile.includes(proof), '個別の照合値は下書きに平文保存しない');
  const appStart = `${ga}?client=app&signup=1&draft=${draft}&app_state=`;
  assert.equal(location(await get(appStart + 'z'.repeat(43))).searchParams.get('error'), 'failed');
  assert.equal(location(await get(`${ga}?signup=1&draft=${draft}`)).href, base + '/register?login=failed');
  assert.equal(location(await get(ga + '?client=app&signup=1&app_state=' + state)).searchParams.get('error'), 'failed');
  let start = await get(appStart + state + '&meeting=fixture');
  assert.equal(location(start).searchParams.get('error'), 'failed');
  start = await get(appStart + state + '&return_to=https%3A%2F%2Fother.invalid');
  assert.equal(location(start).origin, 'https://accounts.google.com');
  assert.ok(!location(start).href.includes('other.invalid'));
  assert.ok(!location(start).href.includes(proof));
  assert.equal(location(await googleBack(get, start, '')).searchParams.get('error'), 'failed');
  assert.equal(await member(fixtures.email), null);
  fixtures.verified = false;
  assert.equal(location(await googleBack(get, start)).searchParams.get('error'), 'failed');
  assert.equal(await member(fixtures.email), null);
  fixtures.verified = true;
  const back = await googleBack(get, start);
  const session = await exchange(post, get, back, fixtures.email);
  assert.equal(session.membership.canUseApp, true);
  const googleMember = await member(fixtures.email);
  assert.equal(googleMember.membership_source, 'lp_signup');
  assert.equal(location(await googleBack(get, start)).searchParams.get('error'), 'failed', '下書き再使用不可');
  await db.prepare('UPDATE members SET invite_code=? WHERE id=?').bind('INVITECODE', googleMember.id).run();

  fixtures.email = 'invitedgoogle@example.invalid';
  const invited = await native({ ...googleInput, invite: 'INVITECODE' });
  assert.equal(invited.status, 200, await invited.clone().text());
  const invitedDraft = (await invited.json()).draft;
  const invitedStart = await get(`${ga}?client=app&signup=1&draft=${invitedDraft}&app_state=${state}`);
  await exchange(post, get, await googleBack(get, invitedStart), fixtures.email);
  assert.equal((await member(fixtures.email)).invited_by, googleMember.id);

  const lineEmail = 'newline@example.invalid';
  const lineInput = { action: 'line-request', consent: true, adult: true, name: 'LINEの架空会員', email: lineEmail, lineConsent: true, mailConsent: false, invite: 'INVITECODE' };
  for (const input of [{ adult: false }, { consent: false }, { lineConsent: false }, { email: googleMember.email }]) {
    assert.equal((await native({ ...lineInput, ...input })).status, 400);
  }
  assert.equal(fixtures.mails.length, 0);
  const lineRequest = await native(lineInput);
  assert.equal(lineRequest.status, 200, await lineRequest.clone().text());
  assert.equal(lineRequest.headers.get('set-cookie'), null);
  const lineDraft = await lineRequest.json();
  const code = fixtures.mails[0].text.match(/確認コード: (\d{6})/)[1];
  assert.deepEqual(fixtures.mails[0].to, [lineEmail]);
  const lineVerify = { action: 'line-verify', ...lineDraft, code, appState: state, exchangeProof: proof };
  assert.equal((await native({ ...lineVerify, browserToken: 'e'.repeat(64) })).status, 400);
  assert.equal((await native({ ...lineVerify, code: code === '000000' ? '000001' : '000000' })).status, 400);
  assert.equal((await native({ ...lineVerify, action: 'line-start' })).status, 400, '未確認メールで進めない');
  const verified = await native(lineVerify);
  assert.equal(verified.status, 200, await verified.clone().text());
  assert.equal(await member(lineEmail), null, 'LINEの認証前には会員を作らない');
  const bridge = (await verified.json()).start;
  assert.match(bridge, /^[0-9a-f]{64}\.[0-9a-f]{64}$/);
  const lineStart = p => get(`${la}?client=app&signup=1&start=${p}`);
  const lineAuth = await lineStart(bridge);
  assert.equal(location(await lineStart(bridge)).searchParams.get('error'), 'failed');
  assert.ok(!location(lineAuth).href.includes(proof) && !location(lineAuth).href.includes(lineEmail));
  assert.equal(location(await lineBack(get, lineAuth, '')).searchParams.get('error'), 'line_canceled');
  const retry = await native({ ...lineVerify, action: 'line-start' });
  const retryBridge = (await retry.json()).start;
  assert.notEqual(retryBridge, bridge);
  const lineSession = await exchange(post, get, await lineBack(get, await lineStart(retryBridge)), lineEmail);
  assert.equal(lineSession.membership.canUseApp, true);
  const lineMember = await member(lineEmail);
  assert.equal(lineMember.display_name, lineInput.name);
  assert.equal(lineMember.invited_by, googleMember.id);
  const lineSaved = await db.prepare('SELECT * FROM line_data_origins WHERE member_id=?').bind(lineMember.id).first();
  assert.equal(lineSaved.email_notice_consent, 0);
  assert.equal(lineSaved.email_from_line, 0);
  assert.equal(lineSaved.name_from_line, 0);
  assert.equal(lineSaved.data_consent_version, '2026-11-11-v4');
  assert.ok(lineSaved.data_consent_at);
  assert.equal(await db.prepare('SELECT id FROM line_signup_drafts WHERE id=?').bind(lineDraft.draftId).first(), null, '完了後に確認用下書きを消す');
  assert.equal((await native({ ...lineVerify, action: 'line-start' })).status, 400);
  assert.equal(fixtures.mails.length, 1, '本人認証の確認メール以外は送らない');

  const email = 'onlyemail@example.invalid';
  const send = { action: 'email-request', email, name: 'メールだけの架空会員', consent: true, adult: true, invite: 'INVITECODE' };
  for (const input of [{ adult: false }, { consent: false }, { name: '' }, { email: 'invalid' }, { invite: 'WRONGINVITE' }]) {
    assert.equal((await native({ ...send, ...input })).status, 400);
  }
  assert.equal(fixtures.mails.length, 1);
  const priorAddress = lineMember.email;
  const existingEmailDraft = (await (await native({ ...send, email: priorAddress })).json()).draftId;
  assert.match(existingEmailDraft, /^[a-f0-9-]{36}$/);
  assert.equal(fixtures.mails.length, 1, '既存会員に新規登録のコードは送らない');
  assert.equal((await native({ action: 'email-verify', email: priorAddress, draftId: existingEmailDraft, code: '000000' })).status, 400);
  assert.equal((await member(priorAddress)).display_name, lineMember.display_name);
  assert.equal((await post('/api/mobile/auth/request-code', { email })).status, 400, '新規候補は旧ログインの発行対象外');

  const emailReq = await native(send);
  assert.equal(emailReq.status, 200, await emailReq.clone().text());
  const firstEmailDraft = (await emailReq.json()).draftId;
  const codeFromMail = () => fixtures.mails.at(-1).html.match(/>([0-9]{6})<\/p>/)[1];
  const firstEmailCode = codeFromMail();
  assert.equal(fixtures.mails.at(-1).subject, 'TASUKI 登録認証コード');
  assert.deepEqual(fixtures.mails.at(-1).to, [email]);
  assert.equal(await member(email), null);
  const emailStored = await db.prepare('SELECT * FROM meeting_registration_codes WHERE draft_id=?').bind(firstEmailDraft).first();
  assert.ok(emailStored);
  assert.notEqual(emailStored.email, email, 'アプリ専用の保存キーに生のメールを置かない');
  assert.notEqual(emailStored.code_hash, firstEmailCode);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM mobile_auth_codes WHERE email=?').bind(email).first()).n, 0);
  assert.equal((await native(send)).status, 400, '1分以内は再送不可');
  assert.equal(fixtures.mails.length, 2);
  assert.equal((await post('/api/register', { action: 'verify', email, code: firstEmailCode, consent: true }, { origin: base })).status, 400, 'Webの直接登録には持ち込めない');
  assert.equal((await post('/api/mobile/auth/verify-code', { email, code: firstEmailCode })).status, 400, '既存のメールコードログインには持ち込めない');
  const verify = (draftId, code, address = email) => native({ action: 'email-verify', email: address, draftId, code });
  assert.equal((await verify(crypto.randomUUID(), firstEmailCode)).status, 400);
  assert.equal((await verify(firstEmailDraft, firstEmailCode, 'another@example.invalid')).status, 400);
  assert.equal((await db.prepare('SELECT attempts FROM meeting_registration_codes WHERE draft_id=?').bind(firstEmailDraft).first()).attempts, 0);
  const wrongEmailCode = firstEmailCode === '000000' ? '000001' : '000000';
  for (let i=0; i<5; i++) assert.equal((await verify(firstEmailDraft,wrongEmailCode)).status, 400);
  assert.equal((await verify(firstEmailDraft,firstEmailCode)).status, 400, '5回誤ると正しい値でも失効');
  await db.prepare("UPDATE meeting_registration_codes SET requested_at='2000-01-01' WHERE draft_id=?").bind(firstEmailDraft).run();
  const resend = await native(send);
  assert.equal(resend.status, 200, await resend.clone().text());
  const nextEmailDraft = (await resend.json()).draftId;
  const nextEmailCode = codeFromMail();
  assert.notEqual(nextEmailDraft, firstEmailDraft);
  assert.equal((await verify(firstEmailDraft, firstEmailCode)).status, 400, '再送後は旧下書きで引き換えられない');
  const pair = await Promise.all([verify(nextEmailDraft, nextEmailCode),verify(nextEmailDraft, nextEmailCode)]);
  assert.deepEqual(pair.map(x=>x.status).sort(), [200,400], '同じコードで並行にセッションを発行しない');
  const emailSession = await pair.find(x=>x.status===200).json();
  assert.ok(emailSession.token);
  const auth = await get('/api/mobile/auth/session',{ authorization: 'Bearer ' + emailSession.token });
  assert.equal(auth.status, 200);
  assert.equal((await auth.json()).membership.canUseApp, true);
  const emailMember = await member(email);
  assert.equal(emailMember.display_name, send.name);
  assert.equal(emailMember.invited_by, googleMember.id);
  for (const kind of ['message', 'offer', 'request', 'newsletter']) assert.equal(emailMember['mail_on_' + kind], 0, '確認メールに同意しても通知は初期OFF');
  assert.equal((await db.prepare('SELECT id FROM meeting_signup_drafts WHERE id=?').bind(nextEmailDraft).first()), null);
  assert.equal((await verify(nextEmailDraft, nextEmailCode)).status, 400, '使用済みコードは再生不可');

  const raceEmail = 'raced@example.invalid';
  const raceSent = await native({ ...send, email: raceEmail, invite: '' });
  assert.equal(raceSent.status, 200, await raceSent.clone().text());
  const raceDraft = (await raceSent.json()).draftId, raceCode = codeFromMail();
  await db.prepare('INSERT INTO members(id,email,display_name,membership_status,created_at) VALUES(?,?,?,?,?)')
    .bind('legacy-race', raceEmail,'既存・停止済み','canceled',new Date().toISOString()).run();
  assert.equal((await verify(raceDraft,raceCode,raceEmail)).status, 400, '後から存在した会員に登録セッションを出さない');
  assert.equal((await member(raceEmail)).membership_status, 'canceled');
  assert.equal((await member(raceEmail)).display_name, '既存・停止済み');

  const prefillInput = { action: 'line-prefill-start', consent: true, adult: true, profileConsent: true, appState: state, exchangeProof: proof };
  const priorMembers = (await db.prepare('SELECT count(*) AS n FROM members').first()).n;
  const priorMails = fixtures.mails.length;
  for (const deny of [{ consent:false }, { adult:false }, { profileConsent:false }]) assert.equal((await native({ ...prefillInput, ...deny })).status, 400);
  const beginPrefill = async () => {
    const init = await native(prefillInput);
    assert.equal(init.status, 200, await init.clone().text());
    const {start} = await init.json();
    const path = `${la}?client=app&prefill=1&start=${start}`;
    const auth = await get(path);
    const params = location(auth);
    assert.equal(params.searchParams.get('scope'), 'openid profile');
    assert.equal(params.searchParams.get('bot_prompt'), null);
    assert.ok(!params.href.includes('email'));
    assert.equal(location(await get(path)).searchParams.get('error'), 'failed', '開始値は一度限り');
    return auth;
  };
  const canceledPrefill = await beginPrefill();
  assert.equal(location(await lineBack(get, canceledPrefill, '')).searchParams.get('error'), 'line_canceled');
  const provisional = await beginPrefill();
  fixtures.sub = 'U' + 'c'.repeat(32);
  fixtures.idProfile = true;
  const returned = await lineBack(get, provisional);
  fixtures.idProfile = false;
  assert.equal(location(returned).searchParams.get('state'), state);
  assert.ok(!location(returned).href.includes('discard') && !location(returned).href.includes(proof));
  assert.equal(cookies(returned).includes('member_session='), false);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM members').first()).n, priorMembers);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM line_accounts WHERE line_user_id=?').bind(fixtures.sub).first()).n, 0);
  assert.equal(fixtures.mails.length, priorMails);
  const codePrefill = location(returned).searchParams.get('code');
  const prefillExchange = { action: 'line-prefill-exchange', code: codePrefill, exchangeProof: proof };
  assert.equal((await native({ ...prefillExchange, exchangeProof: state })).status, 400);
  const candidate = await native(prefillExchange);
  assert.equal(candidate.status, 200, await candidate.clone().text());
  const preview = await candidate.json();
  assert.deepEqual(Object.keys(preview).sort(), ['continuation', 'displayName']);
  assert.equal(preview.displayName, 'LINEの候補名');
  assert.ok(!JSON.stringify(preview).includes('discard'));
  assert.equal((await native(prefillExchange)).status, 400, '表示名引換は再生不可');
  assert.equal((await post(exchangeRequest, {code: codePrefill, state: proof})).status, 400, '表示名引換はログイン用ではない');
  const newLineEmail = 'line-prefilled@example.invalid';
  const prefilledRequest = await native({ ...lineInput, email: newLineEmail, name: '自分で編集した名前' });
  assert.equal(prefilledRequest.status, 200, await prefilledRequest.clone().text());
  const prefilledDraft = await prefilledRequest.json();
  assert.equal(await member(newLineEmail), null);
  const lineConfirm = { action:'line-verify', ...prefilledDraft, code:fixtures.mails.at(-1).text.match(/確認コード: (\d{6})/)[1], appState:state, exchangeProof:proof, prefill:preview.continuation, finishConfirmed:true };
  assert.equal((await native({ ...lineConfirm, finishConfirmed: false })).status, 400, '表示名を取得しても明示的な最終確認が必要');
  assert.equal((await native({ ...lineConfirm, prefill: 'bad' })).status, 400, '任意取得時の古い・無効な照合状態は使わない');
  const finish = await native(lineConfirm);
  assert.equal(finish.status, 200, await finish.clone().text());
  const finishAuth = await lineStart((await finish.json()).start);
  assert.equal(location(finishAuth).searchParams.get('scope'), 'openid');
  fixtures.sub = 'U' + 'd'.repeat(32);
  assert.equal(location(await lineBack(get, finishAuth)).searchParams.get('error'), 'line_mismatch');
  assert.equal(await member(newLineEmail), null);
  fixtures.sub = 'U' + 'c'.repeat(32);
  fixtures.verifiedScope = 'openid profile';
  const properStart = async () => {
    const finalStart = await native({ ...lineConfirm, action:'line-start' });
    assert.equal(finalStart.status, 200, await finalStart.clone().text());
    return lineStart((await finalStart.json()).start);
  };
  const tooBroad = await lineBack(get, await properStart());
  assert.ok(location(tooBroad).searchParams.get('error'));
  assert.equal(await member(newLineEmail), null, '長期保存資格情報にprofile権限を許さない');
  fixtures.verifiedScope = 'openid';
  const completePrefill = await lineBack(get, await properStart());
  await exchange(post, get, completePrefill, newLineEmail);
  const confirmed = await member(newLineEmail);
  assert.equal(confirmed.display_name, '自分で編集した名前');
  assert.equal(confirmed.invited_by, googleMember.id);
  const confirmedOrigins = await db.prepare('SELECT * FROM line_data_origins WHERE member_id=?').bind(confirmed.id).first();
  assert.equal(confirmedOrigins.email_from_line, 0);
  assert.equal(confirmedOrigins.email_notice_consent, 0);
  assert.equal(confirmedOrigins.name_from_line, 0, '保存するのは本人が入力・確認した名前');
  assert.equal(fixtures.mails.length, priorMails+1, '本人確認以外のメールはなし');
} finally { await mf.dispose(); }

const off = makeWorker('isolated-app-registration-off', { MOBILE_REGISTRATION_ENABLED: '' });
try {
  const { base, get, native, post, member } = await fixture(off);
  assert.deepEqual(await (await get(nativeRequest)).json(), { google: false, line: false, email: false, linePrefill: false });
  assert.equal((await native(googleInput)).status, 503);
  assert.equal((await native({ action:'email-request' })).status, 503);
  assert.equal(location(await get(`${ga}?client=app&signup=1&app_state=${state}`)).searchParams.get('error'), 'unconfigured');
  assert.deepEqual(await (await get('/api/auth/line/config')).json(), { login: true, signup: true });
  assert.equal(location(await get(`${la}?client=app&app_state=${state}`)).origin, 'https://access.line.me', '既存のLINEログインは有効');
  fixtures.email = 'weblegacy@example.invalid';
  const existingWebDraft = await post('/api/register', { action: 'draft', consent: true, authProvider: 'google' }, { origin: base });
  const draftId = (await existingWebDraft.json()).draft;
  const webStart = await get(`${ga}?signup=1&draft=${draftId}`);
  assert.equal(location(webStart).origin, 'https://accounts.google.com');
  const webBack = await googleBack(get, webStart);
  assert.equal(location(webBack).pathname, '/register/complete');
  assert.ok(webBack.headers.getSetCookie().some(header => header.startsWith('member_session=')));
  assert.equal((await member(fixtures.email)).membership_status, 'active');
} finally { await off.dispose(); }

const prefillOff = makeWorker('isolated-app-registration-prefill-off', { MOBILE_LINE_PREFILL_ENABLED: 'false' });
try {
  const { get, native } = await fixture(prefillOff);
  assert.deepEqual(await (await get(nativeRequest)).json(), { google:true, line:true, email:true, linePrefill:false });
  assert.equal((await native({action:'line-prefill-start', consent:true, adult:true, profileConsent:true})).status, 503);
  assert.deepEqual(await (await get('/api/auth/line/config')).json(), { login:true, signup:true });
} finally { await prefillOff.dispose(); }

const webDisclosure = readFileSync('app/line-data-consent.ts', 'utf8').match(/^export const LINE_DATA_DISCLOSURE = '([^']+)'/m)[1];
assert.ok(readFileSync('mobile/src/components/native-registration.tsx', 'utf8').includes(webDisclosure), 'LINE情報同意はWebの説明と一致');
console.log('PASS: native Google/LINE/email signup and optional LINE display-name-first, invite, consent and provider gates, proof-bound one-time exchange, OTP, retry/cancel, no premature registration, existing web flow unchanged.');
