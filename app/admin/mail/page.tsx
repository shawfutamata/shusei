import { getAdmin } from '@/app/admin-auth';
import { getAppAccess } from '@/app/app-auth';
import { serviceName } from '@/app/brand';
import { mailOverview } from '@/db/mail-campaigns';
import MailAdmin from './MailAdmin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const admin = await getAdmin();
  if (!admin) {
    const access = await getAppAccess();
    return <main className="admin-locked">
      <div className="admin-locked-card">
        <p>404</p>
        <h1>ページが見つかりません</h1>
        <span>URLをご確認ください。</span>
        {access && <small className="admin-locked-who">いま <b>{access.user.email}</b> でログイン中です。</small>}
        <a href="/api/auth/google/start?return_to=%2Fadmin%2Fmail">Googleでログイン</a>
      </div>
    </main>;
  }
  return <MailAdmin adminName={admin.displayName} adminEmail={admin.email} serviceName={serviceName} initial={await mailOverview()} />;
}
