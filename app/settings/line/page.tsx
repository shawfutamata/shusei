import { redirect } from 'next/navigation';
import { getAppAccess } from '@/app/app-auth';
import { lineMessagingReady } from '@/app/line-auth';
import { lineMessages } from '@/app/line-messages';
import LineSettings from './LineSettings';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'LINE連携', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ line?: string }> }) {
  const access = await getAppAccess();
  if (!access) redirect('/login/member?return_to=%2Fsettings%2Fline');
  const query = await searchParams;
  const code = query.line || '';
  // 通知フラグがオフの成功文言で「下の設定で選べる」と案内しない。
  const initialMessage = code === 'linked' && !lineMessagingReady()
    ? 'LINEと連携しました。このアカウントで、LINEからログインできます。LINEへのお知らせは、まだ送っていません。'
    : lineMessages[code] || '';
  return <LineSettings initialMessage={initialMessage} />;
}
