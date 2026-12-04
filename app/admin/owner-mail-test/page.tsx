import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { body, getAuthorizedTestOwner, ready, subject, testStatus } from '@/app/owner-mail-test';
export const dynamic = 'force-dynamic';

export default async function OwnerMailTestPage() {
  const owner = await getAuthorizedTestOwner();
  if (!owner) notFound();
  if ((await headers()).get('host') !== 'tasuki.club') redirect('https://tasuki.club/admin/owner-mail-test');
  const state = await testStatus();
  const blocked = !['unused','unavailable'].includes(state);
  const result = state==='accepted' ? '送信サービスが受け付けました。受信トレイで到着をご確認ください。'
    : state==='rejected' ? '送信サービスが受け付けませんでした。自動で再送はしません。'
    : blocked ? '先に送信を試行済みです。結果が不明な場合も自動で再送はしません。' : '';
  return <main className="admin">
    <a className="admin-back-to-mypage" href="/admin?tab=analytics">管理ダッシュボードへ</a>
    <section className="viz-card" style={{maxWidth:560,marginTop:18}}>
      <h1>本人限定・テストメール</h1>
      <p>承認済みの文面を、ログイン中のご本人だけに最大1通送ります。他の会員への送信はありません。</p>
      <p>宛先：{owner}</p><p>件名：{subject}</p>
      <p style={{whiteSpace:'pre-wrap'}}>{body}</p>
      {result && <p role="status">{result}</p>}
      {!blocked && ready() && <form action="/api/admin/owner-mail-test" method="post">
        <button className="admin-open-site" style={{minHeight:44}} name="confirm" value="owner-test-v1">自分宛てに1通送る</button>
      </form>}
      {!blocked && !ready() && <p>現在はテスト送信を利用できません。</p>}
    </section>
  </main>;
}
