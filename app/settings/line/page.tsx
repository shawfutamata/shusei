import { redirect } from 'next/navigation';
import { getAppAccess } from '@/app/app-auth';
import { lineMessagingReady } from '@/app/line-auth';
import { lineMessages } from '@/app/line-messages';
import LineSettings from './LineSettings';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'LINE連携', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ line?: string; message?: string | string[]; offer?: string | string[] }> }) {
  const access = await getAppAccess();
  if (!access) redirect('/login/member?return_to=%2Fsettings%2Fline');
  const query = await searchParams;
  const code = query.line || '';
  // 通知フラグがオフの成功文言で「下の設定で選べる」と案内しない。
  const initialMessage = code === 'linked' && !lineMessagingReady()
    ? 'LINEと連携しました。このアカウントで、LINEからログインできます。LINEへのお知らせは、まだ送っていません。'
    : lineMessages[code] || '';
  // アプリからの値は下書きだけ。既存の同意とLINE本人確認なしに保存しない。
  const valid = (value?: string | string[]) => value === '0' || value === '1';
  const mobileDraft = valid(query.message) && valid(query.offer)
    ? { message: query.message === '1', offer: query.offer === '1' }
    : undefined;
  return <LineSettings initialMessage={initialMessage} mobileDraft={mobileDraft} />;
}
