import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import BoardClient from './BoardClient';
import { getAppAccess } from './app-auth';
import { serviceName } from './brand';
import { getBoardData } from '@/db/data';
import BrandMark from './BrandMark';
import LegalLinks from './LegalLinks';
import { isAdminEmail } from './admin-auth';
import { ownerDashboardHref } from './owner-dashboard';
import {memberLoginPath} from './auth-return';
import { requestLinkPath } from './request-link';
import { getPublicRequestTeaser, RequestPublicPreview } from './request-public-preview';
import { recordProductEvent } from '@/db/product-events';

export const metadata = {
  alternates: { canonical: 'https://tasuki.club/' },
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ login?: string; ad?: string; adId?: string; tab?: string; welcome?: string; contact?:string; member?:string; action?:string; meeting?:string; request?:string; feature?:string }> }) {
  // admin.tasuki.club は同じWorkerが受ける。管理画面の入口として使うので、
  // その名前で来た人は掲示板ではなく /admin へ送る。
  // **入れるかどうかは /admin 側でメールを見て決める。** ここは道案内だけ。
  const host = (await headers()).get('host') ?? '';
  if (host.split(':')[0].startsWith('admin.')) redirect('/admin');

  const params = await searchParams;
  const requested = params.request;
  const requestPath = requestLinkPath(requested);
  const requestId = requestPath ? requested : '';
  const featureId=typeof params.feature==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(params.feature)?params.feature:'';
  const access = await getAppAccess();
  if (!access) {
    if (requestId) {
      const teaser = await getPublicRequestTeaser(requestId);
      if (teaser) return <RequestPublicPreview teaser={teaser} requestPath={requestPath} />;
    }
    const { login, tab, contact, member, action, meeting } = params;
    const target=requestPath || (contact?`/?contact=${encodeURIComponent(contact)}`:member?`/?member=${encodeURIComponent(member)}`:action==='post'?`/?action=post${meeting?'&meeting='+encodeURIComponent(meeting):''}`:'');
    if(target)redirect(memberLoginPath(target));
    if (login) redirect(`/login?login=${encodeURIComponent(login)}`);
    if(featureId)redirect(memberLoginPath('/?feature='+encodeURIComponent(featureId)));
    if (tab === 'notifications') redirect(memberLoginPath('/?tab=notifications'));
    if (tab === 'survey' || tab === 'mypage') redirect(`/login/member?return_to=${encodeURIComponent('/?tab=mypage')}`);
    redirect('/login');
  }
  if (!access.membership.canUseApp) {
    return <main className="signin-page"><div className="signin-card"><BrandMark /><p className="eyebrow">MEMBERS ONLY</p><h1>{serviceName}</h1><h2>まだ利用権限がありません。</h2><p>{access.user.email} は会員として登録されていないか、現在利用権限が停止しています。ご入会手続きや状態のご確認は運営窓口までお問い合わせください。</p><small>登録済みの会員メールアドレスでログインし直すと利用できます</small><LegalLinks /></div></main>;
  }
  const { requests, stats, ads } = await getBoardData(access.user);
  await recordProductEvent(access.user.userId, 'tasuki_opened').catch(() => console.error('Product visit could not be recorded'));
  // 出稿枠の決済から戻ってきたかどうか。開く画面をサーバー側で決めておく。
  const { ad, adId, tab, contact, member, action, welcome } = params;
  const adReturn = ad === 'done' || ad === 'cancel' || ad === 'extend-done' || ad === 'extend-cancel' ? ad : '';
  const adReturnId = typeof adId === 'string' && /^[a-zA-Z0-9_-]+$/.test(adId) ? adId : '';
  const initialTab = welcome === 'registered' && !stats.company.trim() ? 'profile' : requestId ? 'search' : featureId ? 'feed' : tab === 'notifications' ? 'notifications' : (tab === 'survey' || tab === 'mypage') ? 'mypage' : contact||member||action==='post' ? 'home' : undefined;
  const target=contact||member||'';
  const validTarget=target.length<=160&&/^[a-zA-Z0-9_-]+$/.test(target);
  const initialMemberId=!requestId&&!contact&&validTarget?member||'':'';
  const initialPost=!requestId&&!validTarget&&action==='post';
  const initialRequest = requestId && initialTab !== 'profile' ? (requests.find((r) => r.id === requestId) ?? null) : null;
  return <BoardClient dashboardHref={ownerDashboardHref(access.user.email, isAdminEmail)} initialFeatureId={featureId} initialRequest={initialRequest} initialRequestUnavailable={Boolean(requestId && !initialRequest && initialTab !== 'profile')} initialMemberId={initialMemberId} initialPost={initialPost} canManageMeetings={isAdminEmail(access.user.email)} initialRequests={requests} initialStats={stats} initialAds={ads} userName={access.user.displayName} adReturn={adReturn} adReturnId={adReturnId} initialTab={initialTab} />;
}
