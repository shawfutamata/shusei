/* eslint-disable @next/next/no-html-link-for-pages -- 配信停止はログイン前に開く。先読みせず通常遷移する。 */
import { serviceName } from '@/app/brand';
import BrandMark from '@/app/BrandMark';
import { unsubscribeState } from '@/db/mail-campaigns';
import '@/app/line.css';
import styles from '@/app/settings/line/LineSettings.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: '配信停止', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; done?: string; error?: string }> }) {
  const query = await searchParams;
  const done = query.done === '1';
  const failed = query.error === '1';
  const state = !done && !failed && query.token ? await unsubscribeState(query.token) : null;
  const invalid = failed || (query.token ? state?.valid === false : !done);
  return <main className={`line-settings-page ${styles.page}`}>
    <header className={styles.bar}><a className={styles.brand} href="/"><BrandMark /><b>{serviceName}</b></a></header>
    <div className={styles.body}>
      <a className={styles.back} href="/">← {serviceName}に戻る</a>
      <div className={styles.header}>
        <p>MAIL</p>
        <h1>{done ? '配信を停止しました' : 'お知らせメールの配信停止'}</h1>
        <span>
          {done ? 'お知らせ・メルマガは、これ以降届きません。'
            : invalid ? 'このリンクでは停止できません。メールに記載されたリンクから、もう一度開いてください。'
            : state && !state.newsletter ? 'お知らせ・メルマガは、すでに停止しています。'
            : 'ボタンを押すと、お知らせ・メルマガだけが止まります。メッセージやオファーのメールは、そのまま届きます。'}
        </span>
      </div>
      {done && <p className={styles.small}>もう一度受け取るときは、ログインしてマイページの「メール配信設定」からオンに戻してください。</p>}
      {!done && !invalid && state?.newsletter && query.token && <form method="post" action="/api/mail/unsubscribe">
        <input type="hidden" name="token" value={query.token} />
        <input type="hidden" name="confirm" value="stop" />
        <button className="line-button" type="submit">配信を停止する</button>
      </form>}
      <footer className={styles.footer}>
        <a href="/settings/mail">メール配信設定を開く</a>
        <a href="/login/member?return_to=%2Fsettings%2Fmail">ログインして受け取りを戻す</a>
      </footer>
    </div>
  </main>;
}
