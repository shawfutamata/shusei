import { lineMessages } from '@/app/line-messages';
import { mobileSignupAppState } from '@/app/mobile-oauth';
import RegisterForm from './RegisterForm';
import './register.css';
export const dynamic='force-dynamic';
export const metadata={title:'アカウント登録 | TASUKI',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{invite?:string;login?:string;client?:string;app_state?:string}>}){
  const q=await searchParams;
  // アプリが付けた照合値だけを登録画面へ渡す。壊れた値は通常のWeb登録として扱う。
  const appState=mobileSignupAppState(q.client ?? '', q.app_state ?? '');
  return <RegisterForm invite={q.invite||''} appState={appState} initialMessage={q.login !== undefined ? lineMessages[q.login] || '認証できませんでした。規約への同意をご確認のうえ、もう一度お進みください。' : ''}/>;
}
