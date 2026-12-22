'use client';

import { useEffect, useRef, useState } from 'react';
import { GoogleMark } from '@/app/login/LoginForm';
import { useLineAvailability } from '@/app/LineLoginButton';
import { LINE_DATA_DISCLOSURE } from '@/app/line-data-consent';
import { serviceName } from '@/app/brand';
import './register.css';

type BusyAction = 'google' | 'request' | 'verify' | null;
type Step = 'choose' | 'line' | 'code';

function digitsOnly(value: string) {
  return value.replace(/\D/g, '').slice(0, 6);
}

export default function RegisterForm({ invite, initialMessage = '' }: { invite: string; initialMessage?: string }) {
  const [consent, setConsent] = useState(false);
  const [lineConsent, setLineConsent] = useState(false);
  const [mailConsent, setMailConsent] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [draftId, setDraftId] = useState('');
  const [code, setCode] = useState('');
  const [lineStarted, setLineStarted] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState(initialMessage);
  const [lineError, setLineError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const line = useLineAvailability();
  const busy = busyAction !== null;
  // LINE登録が閉じているときは、入力途中でも選択画面だけを出す。
  const step: Step = !line.signup ? 'choose' : draftId ? 'code' : lineStarted ? 'line' : 'choose';

  useEffect(() => {
    const update = () => setRemaining(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  useEffect(() => { if (draftId) codeInput.current?.focus(); }, [draftId, resendAt]);
  useEffect(() => { if (lineStarted && !draftId) nameInput.current?.focus(); }, [lineStarted, draftId]);
  useEffect(() => () => pending.current?.abort(), []);

  async function run(action: Exclude<BusyAction, null>) {
    if (pending.current || !consent || (action !== 'google' && !lineConsent)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusyAction(action);
    if (action === 'google') setError(''); else setLineError('');
    const timer = window.setTimeout(() => controller.abort(), 20000);
    let navigating = false;
    try {
      const response = await fetch(action === 'google' ? '/api/register' : '/api/auth/line/registration', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify(action === 'google'
          ? { action: 'draft', consent, invite, authProvider: 'google' }
          : action === 'request'
            ? { action, consent, invite, name, email, lineConsent, mailConsent, ...(draftId ? { draftId } : {}) }
            : { action, draftId, code }),
      });
      const result = await response.json() as { draft?: string; draftId?: string; next?: string; error?: string };
      if (pending.current !== controller) return;
      if (!response.ok) throw new Error(result.error || '登録できませんでした。');
      if (action === 'google') {
        if (!result.draft) throw new Error('登録できませんでした。');
        navigating = true;
        window.location.assign(`/api/auth/google/start?signup=1&draft=${encodeURIComponent(result.draft)}`);
      } else if (action === 'request') {
        if (!result.draftId) throw new Error('確認メールの送信結果を確認できませんでした。');
        setDraftId(result.draftId);
        setCode('');
        setResendAt(Date.now() + 60000);
      } else {
        const expected = `/api/auth/line/start?signup=1&draft=${encodeURIComponent(draftId)}`;
        if (result.next !== expected) throw new Error('登録を最初からやり直してください。');
        navigating = true;
        window.location.assign(expected);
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
    setDraftId('');
    setCode('');
    setLineError('');
  }

  function backToLine() {
    stopPending();
    setDraftId('');
    setCode('');
    setLineError('');
  }

  return <main className="tasuki-register">
    <header className="tasuki-register-brand"><strong>{serviceName}</strong><small>仕事でつながる会員サービス</small></header>

    {step === 'choose' && <>
      <h1>新規会員登録</h1>
      <label className="tasuki-register-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /><span><a href="/terms" target="_blank" rel="noreferrer">利用規約</a>・<a href="/privacy" target="_blank" rel="noreferrer">プライバシーポリシー</a>に同意して登録します。</span></label>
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
      <p className="tasuki-register-lead">メールで確認コードをお送りします。</p>
      <form onSubmit={event => { event.preventDefault(); void run('request'); }}>
        <fieldset disabled={busy} className="tasuki-register-fields">
          <label className="tasuki-register-field" htmlFor="line-register-name"><span>お名前 <b className="tasuki-register-required">必須</b></span><input id="line-register-name" ref={nameInput} type="text" autoComplete="name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></label>
          <label className="tasuki-register-field" htmlFor="line-register-email"><span>メールアドレス <b className="tasuki-register-required">必須</b></span><input id="line-register-email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} maxLength={254} required onChange={event => setEmail(event.target.value)} /></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={lineConsent} onChange={event => setLineConsent(event.target.checked)} /><span>{LINE_DATA_DISCLOSURE}</span></label>
          <label className="tasuki-register-consent"><input type="checkbox" checked={mailConsent} onChange={event => setMailConsent(event.target.checked)} /><span>メッセージ・オファー・おすすめ案件のお知らせをメールで受け取る（任意）</span></label>
        </fieldset>
        {lineError && <p role="alert" className="tasuki-register-error">{lineError}</p>}
        <button type="submit" className="tasuki-register-primary" disabled={!consent || !lineConsent || busy || remaining > 0}>{busyAction === 'request' ? '確認コードを送信中…' : remaining > 0 ? `${remaining}秒後に再送できます` : '確認コードを送る'}</button>
      </form>
    </>}

    {step === 'code' && <>
      <button type="button" className="tasuki-register-back" onClick={backToLine}>‹ 戻る</button>
      <h1>確認コードの入力</h1>
      <p className="tasuki-register-lead"><strong>{email.trim()}</strong>に<br />6桁の確認コードを送りました。</p>
      <form onSubmit={event => { event.preventDefault(); void run('verify'); }}>
        <label className="tasuki-register-field" htmlFor="line-register-code"><span>確認コード</span></label>
        <div className="tasuki-register-otp">
          <input id="line-register-code" ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} required disabled={busy} aria-describedby="line-code-help" onChange={event => setCode(digitsOnly(event.target.value))} onPaste={event => { event.preventDefault(); setCode(digitsOnly(event.clipboardData.getData('text'))); }} />
          {[0, 1, 2, 3, 4, 5].map(index => <span key={index} aria-hidden="true" className={`${code[index] ? 'is-filled' : ''} ${index === Math.min(code.length, 5) ? 'is-active' : ''}`.trim()}>{code[index] || ''}</span>)}
        </div>
        <p id="line-code-help" className="tasuki-register-note">コードは10分間有効です。届かないときは迷惑メールフォルダもご確認ください。</p>
        {lineError && <p role="alert" className="tasuki-register-error">{lineError}</p>}
        <button type="submit" className="tasuki-register-primary" disabled={busy || !/^\d{6}$/.test(code)}>{busyAction === 'verify' ? '確認中…' : '確認してLINEへ進む'}</button>
      </form>
      <div className="tasuki-register-links">
        <button type="button" disabled={busy || remaining > 0} onClick={() => void run('request')}>{busyAction === 'request' ? '再送中…' : remaining > 0 ? `${remaining}秒後に再送できます` : '確認コードを再送する'}</button>
        <button type="button" disabled={busy} onClick={backToLine}>メールアドレスを直す</button>
      </div>
    </>}
  </main>;
}
