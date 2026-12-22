import type { Metadata } from 'next';
import { serviceName } from '../brand';
import { company } from '../company';
import { LegalNav, LegalStyles } from '../LegalPage';
import BillingPortalButton from '../BillingPortalButton';
import { lineMessagingReady } from '../line-auth';
import { lineNotificationSupportAnswer } from '../line-notification-copy';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: `サポート｜${serviceName}`, description: `${serviceName}の使い方とお問い合わせ窓口` };

const contactEmail = company.email;

export default function SupportPage() {
  const faqs = [
    ['ログインできません', '登録したメールアドレスで、Google、連携済みのLINE、またはメールに届く6桁の認証コードからログインしてください。ログイン画面に「LINEでログイン」が出ていないときは、Googleかメールの認証コードをお使いください。「利用権限がありません」と表示される場合は、運営がご利用を停止している可能性があります。下記の窓口へご連絡ください。'],
    ['LINEと連携するには', lineNotificationSupportAnswer(lineMessagingReady())],
    ['認証コードが届きません', '迷惑メールフォルダをご確認ください。届かない場合は1分後に再送できます。それでも届かないときは、登録されているメールアドレスが今お使いのものと一致しているかご確認ください。'],
    ['案件に写真を添えたい', '投稿の画面から写真を1枚まで選べます。写真は端末の中で小さく作り直してから送るので、通信量を抑えられます。一覧では正方形に切り抜いて表示されます。'],
    ['おすすめに案件が出ません', 'マイページの「おすすめに出したい業種」が設定されているかご確認ください。設定した業種の案件が投稿されると、ホームの「あなたにおすすめの案件」に並びます。'],
    ['仲間を招待したい', 'マイページの「仲間を招待する」から、あなた専用の招待リンクをコピーして共有してください。リンクから登録された方は、そのままご利用いただけます。'],
    // 招待の無料月は止めてある（`db/data.ts` の REFERRAL_FREE_MONTHS）。戻すときは、
    // この答えを「招待した方のご利用が7日続くと、有料プランの方は会費が1ヶ月分安くなり、
    // 無料プランの方はスタンダードが1ヶ月使えるようになります（合計6ヶ月分まで）」に戻す。
    ['招待の特典について', '招待リンク（または招待コード）から入会された方の人数で、あなたのランクが上がります。ランクが上がると、案件に付けられる写真や動画、掲示板の絞り込みなど、使えるものが増えます。お手続きは要りません。ランクの特典は、予告なく内容の変更または終了をすることがあります。'],
    ['顔写真の登録は必須ですか', '任意です。写真なしでもプロフィールの保存や案件の投稿・オファーができます。写真はあとから登録・変更できます。'],
    ['料金はかかりますか', '無料プランのままお使いいただけます。Webのマイページから、月額のスタンダードプランへお切り替えいただくこともできます。iPhone・Androidのアプリの中では購入や課金はできません（お手続きはWebのみです）。'],
  ];

  return <main style={styles.page}><article style={styles.card}><LegalStyles /><p style={styles.eyebrow}>SUPPORT</p><h1 style={styles.title}>サポート</h1><p style={styles.lead}>{serviceName}（会員向けのオファー・案件アプリ）のお問い合わせ窓口とよくあるご質問です。</p><section style={styles.contact}><h2 style={styles.contactHeading}>お問い合わせ</h2><p style={styles.body}>ご質問・不具合のご連絡は <a href={`mailto:${contactEmail}`} style={styles.link}>{contactEmail}</a> までお願いします。3営業日以内にご返信します。</p><p style={styles.body}>不具合のご連絡には、お使いの端末（iPhone / Android）とアプリのバージョン、操作の手順を添えていただけると解決が早くなります。</p></section>{faqs.map(([question, answer]) => <section key={question} style={styles.section}><h2 style={styles.heading}>{question}</h2><p style={styles.body}>{answer}</p></section>)}<section id="billing" style={styles.section}><h2 style={styles.heading}>解約・お支払いの変更</h2><p style={styles.body}>スタンダードプランの解約、お支払いカードの変更、領収書のダウンロードは、いずれも下のボタンから同じ画面でお手続きいただけます。<b>解約はいつでもでき、日割りの返金はありませんが、お支払いいただいた期間の末日まではそのままご利用いただけます。</b></p><p style={styles.body}>ボタンを押すと、決済会社（Stripe社）のお手続き画面が開きます。TASUKIにログインした状態でお進みください。うまく開かない場合は <a href={`mailto:${contactEmail}`} style={styles.link}>{contactEmail}</a> へご連絡いただければ、こちらでお手続きします。</p><BillingPortalButton /><p style={styles.body}>解約されたあとも、無料プランとして掲示板の閲覧や案件の投稿（月1件）はお続けいただけます。アカウントごと消したい場合は、次の「アカウントの削除」をご覧ください。</p></section><section style={styles.section}><h2 style={styles.heading}>アカウントの削除</h2><p style={styles.body}>アプリの「マイページ」下部、またはWebのマイページから、アカウント削除を依頼できます。ほかの会員とのやり取りや請求の記録がない場合は、すぐに削除します。記録がある場合は依頼を受け付け、投稿を止め、残す記録を運営が確認します。削除後は元に戻せません。ログインできない場合は <a href="/account/privacy" style={styles.link}>削除・退会の確認画面</a> から依頼できます。詳しくは<a href="/privacy#delete" style={styles.link}>プライバシーポリシー</a>をご覧ください。</p></section><section style={styles.section}><h2 style={styles.heading}>規約とポリシー</h2><LegalNav /></section></article></main>;
}

const styles = {
  page: { minHeight: '100vh', padding: '32px 16px 72px', background: '#f5f8fd', color: '#17233c', fontFamily: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", "Yu Gothic", sans-serif' },
  card: { maxWidth: 820, margin: '0 auto', padding: 'clamp(24px, 5vw, 56px)', border: '1px solid #dce5f2', borderRadius: 24, background: '#fff', boxShadow: '0 20px 60px rgba(28,68,130,.08)' },
  eyebrow: { margin: 0, color: '#2563eb', fontSize: 12, fontWeight: 800, letterSpacing: '.14em' },
  title: { margin: '10px 0 20px', fontSize: 'clamp(30px, 7vw, 46px)', lineHeight: 1.25 },
  lead: { margin: '0 0 34px', color: '#5f7088', fontSize: 16, fontWeight: 600, lineHeight: 1.9 },
  contact: { padding: 'clamp(18px, 3vw, 26px)', borderRadius: 18, background: '#eaf3ff' },
  contactHeading: { margin: '0 0 10px', fontSize: 20, lineHeight: 1.5 },
  section: { padding: '24px 0', borderTop: '1px solid #e7edf5' },
  heading: { margin: '0 0 10px', fontSize: 20, lineHeight: 1.5 },
  body: { margin: '0 0 6px', color: '#4e6078', fontSize: 15, lineHeight: 2 },
  link: { color: '#2563eb', fontWeight: 700 },
} satisfies Record<string, React.CSSProperties>;
