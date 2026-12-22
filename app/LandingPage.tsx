import BrandMark from './BrandMark';
import LandingMenu from './LandingMenu';
import ConnectionSculpture from './ConnectionSculpture';
import { serviceName } from './brand';
import { planCatalog, yearlyYen, YEARLY_DISCOUNT, AD_DAILY_YEN } from './plan-catalog';
import { freeCampaign, campaignUntilLabel } from './campaign';
import { campaignPlan } from './entitlements';
import { AD_MIN_DAYS, AD_MAX_DAYS, placementSlots } from './ad-options';
import styles from './LandingPage.module.css';


function FeatureIcon({ kind }: { kind: 'search' | 'people' | 'message' }) {
  return <svg className={styles.featureIcon} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{kind === 'search' ? <><circle cx="14" cy="14" r="8"/><path d="m20 20 7 7"/></> : kind === 'people' ? <><circle cx="12" cy="10" r="4"/><path d="M4 27v-3a8 8 0 0 1 16 0v3M22 6a4 4 0 0 1 0 8M24 19a7 7 0 0 1 4 6v2"/></> : <><path d="M5 5h22v17H15l-7 6v-6H5Z"/><path d="M10 11h12M10 16h8"/></>}</svg>;
}

function ProductShowcase() {
  return <figure className={styles.productShowcase} aria-label="TASUKIの実際の画面">
    <figcaption className={styles.productCaption}><span aria-hidden="true"/>ACTUAL PRODUCT UI <b>デモデータ</b></figcaption>
    <div className={`${styles.productScreen} ${styles.productScreenBack}`}>
      <img loading="lazy" decoding="async" data-product-screen src="/lp/tasuki-ui-mypage.jpg" width="960" height="1880" alt="TASUKIのマイページ画面"/>
    </div>
    <div className={`${styles.productScreen} ${styles.productScreenFront}`}>
      <img loading="lazy" decoding="async" data-product-screen src="/lp/tasuki-ui-requests.jpg" width="960" height="1880" alt="TASUKIの仕事の掲示板画面"/>
    </div>
    <p className={styles.productNote}><span aria-hidden="true">●</span> 掲示板も会員情報も、ひとつの場所に。</p>
  </figure>;
}

export default function LandingPage({ error = '', pending = false }: { error?: string; pending?: boolean }) {
  const activeCampaign = campaignPlan({ plan: 'free', planPeriodEnd: '', campaignPlan: freeCampaign.plan, campaignPeriodEnd: freeCampaign.until }) === 'standard';
  return <main className={styles.page} id="top">
    <a href="#about" className={styles.skip}>本文へスキップ</a>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <a className={styles.brand} href="#top" aria-label="TASUKI トップ"><BrandMark/><b>{serviceName}</b></a>
        <nav className={styles.desktopNav} aria-label="メインナビゲーション"><a href="#about">TASUKIとは</a><a href="#how">使い方</a><a href="#plans">料金プラン</a><a href="#advertising">広告掲載</a></nav>
        <div className={styles.headerActions}><a className={styles.login} href="/api/auth/google/start">会員ログイン</a><a className={styles.headerCta} href="#start">無料で始める <span aria-hidden="true">↗</span></a></div>
        <LandingMenu/>
      </div>
    </header>
    <section className={styles.hero} aria-labelledby="lp-title">
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>経営者・事業者向けビジネスマッチングサービス</p>
          <h1 id="lp-title">紹介が、<br/>次の商売に<br/>つながる。</h1>
          <p className={styles.heroLead}>あの人の「困った」に、あなたのつながりを。<br/>会員同士の紹介とオファーで、<br className={styles.mobileBreak}/>商売の可能性を広げよう。</p>
          <div className={styles.actions}><a className={styles.primary} href="#start">無料で始める <span aria-hidden="true">↗</span></a><a className={styles.secondary} href="#about">TASUKIを知る <span aria-hidden="true">↓</span></a></div>
          <p className={styles.fine}>GoogleまたはLINEで登録 · 招待コード不要</p>
          {error && <p className={styles.notice} role={pending ? 'status' : 'alert'}>{error}</p>}
        </div>
        <ConnectionSculpture/>
      </div>
    </section>
    <div className={styles.introStrip}><span>経営者・事業者向け</span><span>招待コードなしで登録</span><span>スマホから受注・発注</span></div>
    <section className={styles.productEvidence} aria-labelledby="product-title">
      <div><p className={styles.eyebrow}>CONNECTIONS INTO ACTION</p><h2 id="product-title">つながりを、<br/>動き出す商売へ。</h2><p>案件を探す。仲間を紹介する。<br/>TASUKIの実際の画面をご覧ください。</p><a className={styles.secondary} href="#start">無料で始める ↗</a></div>
      <ProductShowcase/>
    </section>
    <section className={styles.about} id="about" aria-labelledby="about-title">
      <div className={styles.sectionTop}><span>01 / ABOUT TASUKI</span><span>会いたい人に、つながろう。</span></div>
      <div className={styles.aboutIntro}><h2 id="about-title">名刺交換の、その先へ。</h2><p>「お願いできる会社を探している」<br/>「この相談、あの人なら力になれそう」<br/>そんなきっかけを、出会ったあともつなげる場所です。</p></div>
      <div className={styles.collage}>

        <article className={`${styles.story} ${styles.seek}`}><FeatureIcon kind="search"/><span className={styles.smallLabel}>探す・頼む</span><h3>こんな人、<br/>いませんか？</h3><p>案件や困りごとを投稿。<br/>会員のつながりに、相談してみよう。</p><span className={styles.sample}>たとえば：店舗の内装を相談したい</span></article>
        <article className={`${styles.story} ${styles.give}`}><FeatureIcon kind="people"/><span className={styles.smallLabel}>紹介する</span><h3>その人なら、<br/>知っています。</h3><p>仲間の得意を、必要としている人へ。<br/>知り合いを紹介するオファーは無料です。</p></article>
        <article className={`${styles.story} ${styles.offer}`}><FeatureIcon kind="message"/><span className={styles.smallLabel}>商売につなぐ</span><h3>その仕事、<br/>力になれます。</h3><p>自社で請け負うオファーも。<br/>スタンダードなら、自分の商売にも活用できます。</p><span className={styles.smallLabel}>STANDARD</span></article>
      </div>

    </section>
    <section className={styles.lavenderBand} aria-labelledby="give-title"><p className={styles.eyebrow}>GOOD CONNECTIONS. GREAT BUSINESS.</p><h2 id="give-title">あなたの「知っている」が、<br/>誰かの力になる。</h2><p>紹介は、商売をつなぐ最初の一歩。<br/>いつものつながりを、毎日の商売の力に。</p><a href="#start">仲間と一緒に始める <span aria-hidden="true">→</span></a></section>
    <section className={styles.how} id="how" aria-labelledby="how-title">
      <div className={styles.sectionTop}><span>02 / HOW TO JOIN</span><span>GoogleまたはLINEで登録。</span></div>
      <div className={styles.howGrid}><div className={styles.howArt}><p className={styles.smallLabel}>YOUR NEXT CONNECTION</p><h3>アカウント登録が、<br/>新しい商売の入口に。</h3><div className={styles.joinDiagram}><div><span>01</span><b>無料登録</b><small>招待コードは不要</small></div><span aria-hidden="true">↓</span><div><span>02</span><b>本人認証</b><small>GoogleまたはLINEで確認</small></div><span aria-hidden="true">↓</span><div><span>03</span><b>TASUKIを利用</b><small>案件を見る・仕事を依頼する</small></div></div></div><div className={styles.steps}><h2 id="how-title">つながる準備は、<br/>この3ステップ。</h2><ol>{[
        ['登録する', '招待コードは不要です。GoogleまたはLINEで登録します。'],
        ['本人認証をする', '本人確認が完了すると、すぐに利用できます。ログインはメールの認証コードでも行えます。'],
        ['さっそく、つながる', '確認完了後、案件を見たり、仕事を依頼したりできます。'],
      ].map(([title, body], i) => <li key={title}><span>0{i + 1}</span><div><h3>{title}</h3><p>{body}</p></div></li>)}</ol><a href="#start" className={styles.primary}>無料でアカウント登録 <span aria-hidden="true">↗</span></a></div></div>
    </section>
    <section className={styles.plans} id="plans" aria-labelledby="plans-title">
      <div className={styles.sectionTop}><span>03 / MEMBERSHIP</span><span>紹介は無料。もっと使うならスタンダード。</span></div>
      <div className={styles.planHeading}><h2 id="plans-title">あなたのペースで、<br/>商売を広げよう。</h2></div>
      {activeCampaign && <div className={styles.campaign}><b>{freeCampaign.name}</b><p><strong>{campaignUntilLabel()}まで、全機能と広告掲載料が完全無料。</strong><br/>お申し込みもお支払いも不要です。終了後に自動で有料契約へ切り替わることはありません。以下は通常料金です。</p></div>}
      <div className={styles.planCards}>
        <article className={styles.planCard}><span className={styles.smallLabel}>FREE</span><h3>まずは、つながる。</h3><div className={styles.price}>0<span>円</span></div><p>無料プラン</p><ul><li>掲示板の閲覧・会員検索</li><li>知り合いを紹介するオファー</li><li>案件の投稿は何件でも</li><li>メッセージは月3人まで新しく送れる</li></ul><p className={styles.planNote}>通常、届いたオファーの内容確認・返信と、自社で請け負うオファーにはスタンダードが必要です。お返事と、すでにやり取りしている方へのメッセージは、いつでもお送りいただけます。</p><a href="#start" className={styles.secondary}>無料で始める ↗</a></article>
        <article className={`${styles.planCard} ${styles.standard}`}><span className={styles.smallLabel}>STANDARD</span><h3>もっと、商売につなぐ。</h3><div className={styles.price}>{planCatalog.standard.monthlyYen.toLocaleString('ja-JP')}<span>円 / 月</span></div><p>年払い {yearlyYen('standard').toLocaleString('ja-JP')}円 / 年 <b className={styles.discount}>{YEARLY_DISCOUNT * 100}%OFF</b></p><ul><li>無料プランの機能すべて</li><li>案件の投稿は何件でも</li><li>届いたオファーの内容確認・返信</li><li>自社で請け負うオファー</li><li>メッセージは何人にでも送れる</li></ul><a href="#start" className={styles.primary}>{activeCampaign ? '無料で試す' : 'アカウント登録'} ↗</a></article>
      </div>
      <div className={styles.ads} id="advertising"><div><span className={styles.smallLabel}>LET YOUR BUSINESS BE SEEN</span><h3>あなたの商売を、<br/>会員に届ける広告枠。</h3><p>{activeCampaign ? <>{campaignUntilLabel()}まで、広告掲載料も無料。<br/>最短{AD_MIN_DAYS}日〜最長{AD_MAX_DAYS}日で掲載できます。</> : <>掲載日数に応じた日割り料金。<br/>最短{AD_MIN_DAYS}日〜最長{AD_MAX_DAYS}日で掲載できます。</>}</p></div><div className={styles.adPrices}><div><span>バナー広告 · {placementSlots('banner')}枠</span><b>{activeCampaign ? 0 : AD_DAILY_YEN.banner}円<small> / 日</small></b></div><div><span>掲示板上位 · {placementSlots('list')}枠</span><b>{activeCampaign ? 0 : AD_DAILY_YEN.list}円<small> / 日</small></b></div><p>{activeCampaign ? `${freeCampaign.name}期間中の料金です。出稿条件・空き枠はログイン後にご確認ください。` : '出稿条件・空き枠は、ログイン後の広告申込画面でご確認ください。'}</p></div></div>
    </section>
    <section className={styles.faq} aria-labelledby="faq-title">
      <p className={styles.eyebrow}>QUESTIONS & ANSWERS</p>
      <h2 id="faq-title">はじめる前に、知っておきたいこと。</h2>
      <details><summary>TASUKIはどんなサービスですか？</summary><p>経営者・事業者向けの招待制ビジネスマッチングサービスです。案件の投稿や会員検索、知り合いの紹介を通じて、新しい商売や協業のきっかけをつなぎます。</p></details>
      <details><summary>無料で利用できますか？</summary><p>{campaignUntilLabel()}までのキャンペーン期間中は、全機能と広告掲載料が無料です。お支払い手続きは不要で、終了後に自動課金されることもありません。通常のプランは<a href="#plans">料金プラン</a>をご覧ください。</p></details>
      <details><summary>登録に必要なものは何ですか？</summary><p>GoogleまたはLINEで登録できます。招待コードは必要ありません。新規登録は、本人認証が完了するとすぐに利用できます。登録後のログインは、メールに届く6桁の認証コードでも行えます。</p></details>
      <details><summary>登録後、すぐに利用できますか？</summary><p>安心して利用できる環境を保つため、登録後に運営が確認します。確認についてご不明な点は<a href="/support">運営窓口</a>へお問い合わせください。</p></details>
    </section>
    <section className={styles.start} id="start" aria-labelledby="start-title"><div className={styles.startInner}><div className={styles.startCopy}><p className={styles.eyebrow}>LET’S CONNECT</p><h2 id="start-title">次のご縁は、<br/>あなたの<br/>つながりから。</h2><p>招待コードなしでアカウント登録。<br/>TASUKIで最初の一歩を。</p></div><div className={styles.startCard}><p className={styles.smallLabel}>FREE ACCOUNT</p><h3>TASUKIを始める</h3><a className={styles.primary} href="/register">Google・メールで無料登録 <span aria-hidden="true">↗</span></a><p className={styles.memberLogin}>新規登録は、本人認証後すぐにご利用いただけます。</p><a className={styles.memberLogin} href="/login/member">登録済みの方：ログイン ↗</a></div></div></section>
    <footer className={styles.footer}><a className={styles.brand} href="#top"><BrandMark/><b>{serviceName}</b></a><p>人から人へ。商売のたすきをつなぐ。</p><nav aria-label="規約とお問い合わせ"><a href="/terms">利用規約</a><a href="/privacy">プライバシーポリシー</a><a href="/refund">返金・キャンセル</a><a href="/tokushoho">特定商取引法に基づく表記</a><a href="/support">お問い合わせ</a></nav><small>運営：株式会社ColourJam</small></footer>
  </main>;
}
