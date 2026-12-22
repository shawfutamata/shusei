import { serviceName } from '@/app/brand';
import { company } from '@/app/company';
import { LINE_DATA_CONSENT_VERSION, LINE_LINK_DISCLOSURE } from '@/app/line-data-consent';
import { lineMessagingReady } from '@/app/line-auth';
import { LOGIN_AFTER_LINE_UNLINK, lineNotificationAboutLead } from '@/app/line-notification-copy';
import styles from './page.module.css';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'LINE連携と情報の取扱い', robots: { index: false, follow: false } };
export default function LineInformationPage() {
  const notificationsReady = lineMessagingReady();
  return <main className={styles.page}>
    <a className={styles.back} href="/settings/line">← LINE連携の設定に戻る</a>
    <header><p className={styles.eyebrow}>連携する前に</p><h1>LINE連携と情報の取扱い</h1><p>連携への同意を選ぶ前にご確認ください。このページを開くだけで、同意や連携・通知が始まることはありません。</p></header>
    <section aria-labelledby="consent-title"><h2 id="consent-title">連携時に同意する内容</h2><p className={styles.disclosure}>{LINE_LINK_DISCLOSURE}</p><small>同意内容の版：{LINE_DATA_CONSENT_VERSION}</small></section>
    <section><h2>取得・保存するもの</h2><dl><div><dt>LINEのユーザーID</dt><dd>連携したLINEアカウントを識別するために利用します。</dd></div><div><dt>暗号化した認証トークン</dt><dd>LINEへの認証状態を確認し、連携を管理するために保存します。</dd></div></dl><p>ログイン・連携管理と、ご本人が希望したLINE通知のために利用します。連携中は、これらの情報を24時間を超えて保存・利用します。</p><p>LINEのお名前・メールアドレスは取得しません。友だち状態は照会・保存しません。{serviceName}にご本人が登録した氏名・メールアドレスは、LINEから取得する情報とは別です。</p></section>
    <section id="notifications"><h2>お知らせは別々に選べます</h2><p>{lineNotificationAboutLead(notificationsReady)}</p><p>LINE連携への同意だけでは、LINE通知を有効にしません。通知を最初に設定する際はオフで、ご本人が「新しいメッセージ」「新しいオファー・リファラル」から選んで保存します。選んだお知らせをLINEへ送ることに同意して保存し、両方外すと通知を停止します。</p><p>保存時にLINEで本人確認します。通知には相手の名前やメッセージ本文を載せず、届いたことだけをお知らせします。公式LINEの友だち追加が必要です。友だち・ブロック状態は照会しないため、未追加・ブロック中などは設定しても届かない場合があります。</p><p>LINEでブロックすると通知は届きません。ブロック解除だけで通知設定が再開するとは限りません。必要な通知を設定画面でご確認ください。通知停止を行っても、既に送信中のお知らせは取り消せない場合があります。</p><p>メールのお知らせはLINE通知とは別の設定です。LINE連携画面の「メールのお知らせを停止」では、メッセージ・新着案件・オファー・お知らせメルマガをまとめて止めます。種類ごとに戻すときは、ログイン後のメール配信設定で選べます。止めても、ご自身で依頼する本人確認コードは送信されます。</p></section>
    <section id="unlink"><h2>LINE連携を解除すると</h2><ul><li>LINE通知を止め、LINE側の{serviceName}との連動も解除します。</li><li>LINEでログインした端末はログアウトします。</li><li>会員情報・投稿・ご本人が登録した氏名やメールアドレスは残ります。</li><li>{LOGIN_AFTER_LINE_UNLINK}</li></ul><p>登録メールへの確認コードで本人確認を行います。LINE側の連動解除が確認できない場合は「処理中」として扱い、解除完了とは表示しません。同じLINEでの再確認や再試行が必要になることがあります。解除が確認できた後、稼働中のサービスからLINEユーザーIDとの紐付け、暗号化した認証トークン、LINE用のログイン状態、関連する通知記録を削除します。会員情報・投稿と、同意内容や同意日時などの記録は残ります。バックアップ等の記録は同時に消去されるものではありません。</p><p>本人確認の手続きをキャンセルしても、通知停止や、既にLINEへ送信した解除処理は取り消されません。バックアップ等の取扱いは運営窓口へご確認ください。</p></section>
    <section id="withdraw"><h2>退会・削除について</h2><p>LINE連携の解除だけでは{serviceName}を退会しません。退会・削除は、マイページまたは確認画面から依頼できます。共有のやり取りや請求の記録がない場合はすぐに削除し、記録がある場合は依頼を受け付けて運営が確認します。</p><p>操作前に対象と注意事項を確認します。バックアップ等の記録は、通常の画面操作と同時には消えません。</p></section>
    <section><h2>お問い合わせ</h2><p>連携解除やデータの取扱いを確認したい場合は、{company.email} へお問い合わせください。</p><a href="/account/privacy">ログインできない場合のLINE連携解除・退会確認</a><a href="/privacy">プライバシーポリシー</a></section>
    <a className={styles.returnButton} href="/settings/line">設定画面に戻る</a>
  </main>;
}
