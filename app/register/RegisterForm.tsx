'use client';

import { useEffect, useRef, useState } from 'react';
import { GoogleMark } from '@/app/login/LoginForm';
import { useLineAvailability } from '@/app/LineLoginButton';
import { FEATURE_MATERIAL_CONSENT_TEXT, FEATURE_MATERIAL_CONSENT_VERSION } from '@/app/feature-material-consent';
import { LINE_DATA_DISCLOSURE } from '@/app/line-data-consent';
import { serviceName } from '@/app/brand';
import './register.css';

type BusyAction = 'google' | 'line' | 'complete' | null;
type Step = 'choose' | 'line' | 'verified';

function safeLineNext(next: string) {
  return /^\/api\/auth\/line\/start\?signup=1&draft=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(next)
    || /^https:\/\/liff\.line\.me\/\d{8,12}-[A-Za-z0-9]+\?t=[a-f0-9]{64}$/.test(next);
}

function safeCompleteNext(next: string) {
  return next === '/register/complete'
    || /^\/register\/app-return\?code=[A-Za-z0-9_-]{43,128}&state=[A-Za-z0-9_-]{43,128}$/.test(next);
}

export default function RegisterForm({ invite, initialMessage = '', appState = '', lineVerified = false }: { invite: string; initialMessage?: string; appState?: string; lineVerified?: boolean }) {
  const [consent, setConsent] = useState(false);
  const [lineConsent, setLineConsent] = useState(false);
  const [mailConsent, setMailConsent] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [lineStarted, setLineStarted] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState(initialMessage);
  const [lineError, setLineError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const line = useLineAvailability();
  const busy = busyAction !== null;
  // LINE登録が閉じているときは、入力途中でも選択画面だけを出す。ログイン経由の本人確認済みは別。
  const step: Step = lineVerified ? 'verified' : !line.signup ? 'choose' : lineStarted ? 'line' : 'choose';

  useEffect(() => { if (step === 'line' || step === 'verified') nameInput.current?.focus(); }, [step]);
  useEffect(() => () => pending.current?.abort(), []);

  async function run(action: Exclude<BusyAction, null>) {
    if (pending.current) return;
    if (action !== 'complete' && (!consent || (action !== 'google' && !lineConsent))) return;
    if (action === 'complete' && (!consent || !lineConsent)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusyAction(action);
    if (action === 'google') setError(''); else setLineError('');
    const timer = window.setTimeout(() => controller.abort(), 20000);
    let navigating = false;
    try {
      const response = await fetch(action === 'google' ? '/api/register' : '/api/auth/line/registration', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: controller.signal, credentials: 'same-origin',
        body: JSON.stringify(action === 'google'
          ? { action: 'draft', consent, featureMaterialConsentVersion: consent ? FEATURE_MATERIAL_CONSENT_VERSION : '', invite, authProvider: 'google' }
          : action === 'complete'
            ? { action: 'complete', consent, featureMaterialConsentVersion: consent ? FEATURE_MATERIAL_CONSENT_VERSION : '', invite, name, email, lineConsent, mailConsent }
            : { action: 'start', consent, featureMaterialConsentVersion: consent ? FEATURE_MATERIAL_CONSENT_VERSION : '', invite, name, email, lineConsent, mailConsent, ...(appState ? { client: 'app', appState } : {}) }),
      });
      const result = await response.json() as { draft?: string; next?: string; error?: string };
      if (pending.current !== controller) return;
      if (!response.ok) throw new Error(result.error || '登録できませんでした。');
      if (action === 'google') {
        if (!result.draft) throw new Error('登録できませんでした。');
        navigating = true;
        window.location.assign(`/api/auth/google/start?signup=1&draft=${encodeURIComponent(result.draft)}${appState ? `&client=app&app_state=${encodeURIComponent(appState)}` : ''}`);
      } else if (action === 'complete') {
        if (!result.next || !safeCompleteNext(result.next)) throw new Error('登録を最初からやり直してください。');
        navigating = true;
        window.location.assign(result.next);
      } else {
        if (!result.next || !safeLineNext(result.next)) throw new Error('登録を最初からやり直してください。');
        navigating = true;
        window.location.assign(result.next);
      }
    } catch (cause) {
      if (pending.current !== controller) return;
      const message = controller.signal.aborted ? '通信を確認できませんでした。少し待って再試行してください。' : cause instanceof Error ? cause.message : '通信できませんでした。';
      if (action === 'google') setError(message); else setLineError(message);
    } finally {
      window.clearTimeout(timer);
      if (pending.current === controller && !navigating) { pending.current = null; setBusyAction(null); }
    }
  }

  function stopPending() {
    pending.current?.abort();
    pending.current = null;
    setBusyAction(null);
  }

  function backToChoose() {
    stopPending();
    setLineStarted(false);
    setLineError('');
  }

  return <main className="tasuki-register">
    <header className="tasuki-register-brand"><strong>{serviceName}</strong><small>仕事でつながる会員サービス</small></header>

    {step === 'choose' && <>
      <h1>新規会員登録</h1>
      <label className="tasuki-register-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /><span><a href="/terms" target="_blank" rel="noreferrer">利用規約</a>・<a href="/privacy" target="_blank" rel="noreferrer">プライバシーポリシー</a>に同意して登録します。<br/><br/><strong>特集素材の利用（利用規約 第7条）</strong><br/>{FEATURE_MATERIAL_CONSENT_TEXT}</span></label>
      {error && <p role="alert" className="tasuki-register-error">{error}</p>}
      <button type="button" className="tasuki-register-google" aria-label="Googleで登録" disabled={!consent || busy} onClick={() => void run('google')}>
        <span className="tasuki-register-google-label"><span className="tasuki-register-google-mark"><GoogleMark /></span>{busyAction === 'google' ? '確認中…' : 'Googleで登録'}</span>
        <small>入力なしで、すぐに登録できます</small>
      </button>
      {line.signup && <button type="button" className="tasuki-register-line" aria-label="LINEで登録" disabled={!consent || busy} onClick={() => { setError(''); setLineError(''); setLineStarted(true); }}>
        <span>LINEで登録</span>
        <small>お名前とメールアドレスを入力します</small>
      </button>}
      <p className="tasuki-register-login"><a href="/login/member">すでに会員の方はこちら（ログイン）</a></p>
    </>}

    {step === 'line' && <>
      <button type="button" className="tasuki-register-back" onClick={backToChoose}>‹ 戻る</button>
      <h1>LINEで登録</h1>
      <p className="tasuki-register-lead">お名前とメールアドレスを入力したあと、LINEで本人確認します。</p>
      <form onSubmit={event => { event.preventDefault(); void run('line'); }}>
        <fieldset disabled={busy} className="tasuki-register-fields">
          <label className="tasuki-register-field" htmlFor="line-register-name"><span>お名前 <b className="tasuki-register-required">必須</b></span><input id="line-register-name" ref={nameInput} type="text" autoComplete="name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></label>
          <label className="tasuki-register-field" htmlFor="line-register-email"><span>メールアドレス <b className="tasuki-register-required">必須</b></span><input id="line-register-email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} maxLength={254} required onChange={event => setEmail(event.target.value)} /></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span><a href="/terms" target="_blank" rel="noreferrer">利用規約</a>・<a href="/privacy" target="_blank" rel="noreferrer">プライバシーポリシー</a>に同意して登録します。<br/><br/><strong>特集素材の利用（利用規約 第7条）</strong><br/>{FEATURE_MATERIAL_CONSENT_TEXT}</span></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={lineConsent} onChange={event => setLineConsent(event.target.checked)} /><span>{LINE_DATA_DISCLOSURE}</span></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={mailConsent} onChange={event => setMailConsent(event.target.checked)} /><span>メッセージ・オファー・おすすめ案件のお知らせをメールで受け取る（任意）</span></label>
        </fieldset>
        {lineError && <p role="alert" className="tasuki-register-error">{lineError}</p>}
        <button type="submit" className="tasuki-register-primary" disabled={!consent || !lineConsent || busy}>{busyAction === 'line' ? 'LINEへ進んでいます…' : 'LINEへ進む'}</button>
      </form>
    </>}

    {step === 'verified' && <>
      <h1>新規会員登録</h1>
      <p className="tasuki-register-line-ready">LINE認証が完了しました。続けて会員情報を入力すると、登録と同時にLINE連携も完了します。</p>
      <form onSubmit={event => { event.preventDefault(); void run('complete'); }}>
        <fieldset disabled={busy} className="tasuki-register-fields">
          <label className="tasuki-register-field" htmlFor="line-verified-name"><span>お名前 <b className="tasuki-register-required">必須</b></span><input id="line-verified-name" ref={nameInput} type="text" autoComplete="name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></label>
          <label className="tasuki-register-field" htmlFor="line-verified-email"><span>メールアドレス <b className="tasuki-register-required">必須</b></span><input id="line-verified-email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} maxLength={254} required onChange={event => setEmail(event.target.value)} /></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span><a href="/terms" target="_blank" rel="noreferrer">利用規約</a>・<a href="/privacy" target="_blank" rel="noreferrer">プライバシーポリシー</a>に同意して登録します。<br/><br/><strong>特集素材の利用（利用規約 第7条）</strong><br/>{FEATURE_MATERIAL_CONSENT_TEXT}</span></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={lineConsent} onChange={event => setLineConsent(event.target.checked)} /><span>{LINE_DATA_DISCLOSURE}</span></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={mailConsent} onChange={event => setMailConsent(event.target.checked)} /><span>メッセージ・オファー・おすすめ案件のお知らせをメールで受け取る（任意）</span></label>
        </fieldset>
        {lineError && <p role="alert" className="tasuki-register-error">{lineError}</p>}
        <button type="submit" className="tasuki-register-primary" disabled={!consent || !lineConsent || busy}>{busyAction === 'complete' ? '登録しています…' : '登録する'}</button>
      </form>
      <p className="tasuki-register-login"><a href="/login/member">すでに会員の方はこちら（GoogleまたはメールでログインしてマイページからLINE連携）</a></p>
    </>}
  </main>;
}
