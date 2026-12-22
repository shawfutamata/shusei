import { cookies } from 'next/headers';
import { lineMessages } from '@/app/line-messages';
import { mobileSignupAppState } from '@/app/mobile-oauth';
import { LINE_LOGIN_SIGNUP_COOKIE, LINE_LOGIN_SIGNUP_EXPIRED, readLineLoginSignupPending } from '@/db/line-login-signup';
import RegisterForm from './RegisterForm';
import './register.css';
export const dynamic='force-dynamic';
export const metadata={title:'アカウント登録 | TASUKI',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{invite?:string;login?:string;client?:string;app_state?:string;from?:string}>}){
  const q=await searchParams;
  const pending=await readLineLoginSignupPending((await cookies()).get(LINE_LOGIN_SIGNUP_COOKIE)?.value);
  // アプリが付けた照合値だけを登録画面へ渡す。壊れた値は通常のWeb登録として扱う。
  const appState=pending?.appState || mobileSignupAppState(q.client ?? '', q.app_state ?? '');
  const fromLine=q.from==='line';
  const initialMessage=pending
    ? ''
    : fromLine
      ? LINE_LOGIN_SIGNUP_EXPIRED
      : q.login !== undefined ? lineMessages[q.login] || '認証できませんでした。規約への同意をご確認のうえ、もう一度お進みください。' : '';
  return <RegisterForm invite={q.invite||''} appState={appState} lineVerified={Boolean(pending)} initialMessage={initialMessage}/>;
}
