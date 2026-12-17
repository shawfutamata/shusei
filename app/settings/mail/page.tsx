import { redirect } from 'next/navigation';
import { getAppAccess } from '@/app/app-auth';
import MailSettings from './MailSettings';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'メール配信設定', robots: { index: false, follow: false } };

export default async function Page() {
  const access = await getAppAccess();
  if (!access) redirect('/login/member?return_to=%2Fsettings%2Fmail');
  return <MailSettings />;
}
