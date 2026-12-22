'use client';

import { useState } from 'react';
import LineLoginButton, { useLineAvailability } from '../LineLoginButton';
import Welcome from './Welcome';
import BrandMark from '../BrandMark';
import LegalLinks from '../LegalLinks';

export default function LoginForm({ initialMessage = '', standalone = false, returnTo = '/', purpose = 'member', emailLogin = true }: { initialMessage?: string; standalone?: boolean; returnTo?: string; purpose?: 'member' | 'admin'; emailLogin?: boolean }) {
  const line = useLineAvailability();
  const googleReturn = standalone ? returnTo : '/';
  const showEmailLogin = purpose === 'member' && emailLogin;
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialMessage);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (step === 'email') {
        await post('/api/auth/request-code', { email });
        setStep('code');
        setMessage('登録されているメールアドレスであれば、6桁の認証コードを送りました。届かない場合は、迷惑メールフォルダもご確認ください。コードの有効期限は10分です。');
      } else {
        await post('/api/auth/session', { email, code });
        window.location.href = returnTo;
        return;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '処理できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  const heading = purpose === 'admin' ? '運営ログイン' : step === 'code' && showEmailLogin ? '認証コードを入力' : '会員ログイン';
  const intro = purpose === 'admin'
    ? '運営用として登録されたメールアドレスのGoogleアカウントでログインしてください。ログイン後、この管理画面に戻ります。'
    : step === 'code' && showEmailLogin
      ? 'メールに届いた6桁を入力してください。審査用など、案内された番号がある場合はそちらを使います。'
      : line.login
        ? 'Google、連携済みのLINE、または登録メールに届く6桁の認証コードでログインできます。'
        : 'Google、または登録メールに届く6桁の認証コードでログインできます。';

  const card = <>
    <BrandMark />
    <p className="eyebrow">{purpose === 'admin' ? 'OPERATIONS' : '会員ログイン'}</p>
    <h2>{heading}</h2>
    <p>{intro}</p>
    {!(showEmailLogin && step === 'code') && <a className="primary-button google-button" href={`/api/auth/google/start?return_to=${encodeURIComponent(googleReturn)}`}><GoogleMark />Googleでログイン</a>}
    {purpose === 'member' && !(showEmailLogin && step === 'code') && <LineLoginButton returnTo={googleReturn} />}
    {showEmailLogin && <>
      {step === 'email' && <div className="login-divider"><span>または</span></div>}
      <form onSubmit={submit}>
        <label className="login-field"><span>{step === 'email' ? 'メールアドレス' : '認証コード'}</span>{step === 'email'
          ? <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required />
          : <input className="login-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} required />}</label>
        {!!message && <p className="login-message" role="status">{message}</p>}
        <button className="primary-button" disabled={busy}>{busy ? '処理しています…' : step === 'email' ? '認証コードを送る' : 'ログインする'}</button>
        {step === 'code' && <button type="button" className="login-back" onClick={() => { setStep('email'); setCode(''); setMessage(''); }}>メールアドレスを変更</button>}
      </form>
    </>}
    {!showEmailLogin && !!message && <p className="login-message" role="status">{message}</p>}
    {purpose === 'member' && <section className="login-registration" aria-label="新規登録のご案内"><h3>初めてTASUKIを使う方へ</h3><p>こちらは登録済みの方のログイン画面です。</p><a className="secondary-link" href="/register">無料アカウントを作成 →</a><p>{line.signup ? 'GoogleまたはLINEで登録できます。' : 'Googleで登録できます。'}登録後のログインは、Google・LINE・メールの認証コードが使えます。<br />新規登録は、本人認証後すぐに利用できます。</p></section>}
    <small>{purpose === 'admin' ? '運営用アカウントでログインできない場合は運営窓口へお問い合わせください。' : line.login ? '登録済みでログインできない方は、Google・連携済みのLINE・登録メールの認証コードをお試しください。解決しない場合は運営窓口へお問い合わせください。' : '登録済みでログインできない方は、Googleまたは登録メールの認証コードをお試しください。運営確認待ちの場合は運営窓口へお問い合わせください。'}</small>
    {purpose === 'member' && <p><a href="/account/privacy">LINE連携の解除・退会について</a></p>}
    <LegalLinks />
  </>;

  const form = <section className="signin-card">{card}</section>;
  if (standalone) return <main className="member-login-page"><header><a href="/login" className="welcome-brand"><BrandMark /><span>TASUKI</span></a><a href="/login">サービス紹介へ戻る</a></header><section className="member-login-shell">{form}</section></main>;
  return <Welcome initialMessage={initialMessage}>{form}</Welcome>;
}

export function GoogleMark() {
  return <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2.1 5-4.4 6.6v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.1z" /><path fill="#34A853" d="M24 46c6 0 11-2 14.5-5.4l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.6-3.9-12.3-9.1H4.4v5.7C7.9 41 15.4 46 24 46z" /><path fill="#FBBC05" d="M11.7 28.1c-.4-1.3-.7-2.7-.7-4.1s.2-2.8.7-4.1v-5.7H4.4C2.9 17.1 2 20.4 2 24s.9 6.9 2.4 9.8l7.3-5.7z" /><path fill="#EA4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 30 2 24 2 15.4 2 7.9 7 4.4 14.2l7.3 5.7c1.7-5.2 6.6-9.1 12.3-9.1z" /></svg>;
}

async function post(path: string, body: Record<string, string>) {
  const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || '通信に失敗しました。');
  return data;
}
