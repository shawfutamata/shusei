'use client';
import { useEffect, useState } from 'react';
import styles from './LineConnectionCard.module.css';

type Connection = { linked: boolean; enabled: boolean; canEnable: boolean; notificationsReady: boolean; notifyMessage: boolean; notifyOffer: boolean };
type View = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; connection: Connection };
function readConnection(value: unknown): Connection {
  if (!value || typeof value !== 'object') throw new Error('Invalid connection status');
  const data = value as Record<string, unknown>;
  for (const key of ['linked', 'enabled', 'canEnable', 'notificationsReady', 'notifyMessage', 'notifyOffer']) {
    if (typeof data[key] !== 'boolean') throw new Error('Invalid connection status');
  }
  return { linked: data.linked as boolean, enabled: data.enabled as boolean, canEnable: data.canEnable as boolean, notificationsReady: data.notificationsReady as boolean, notifyMessage: data.notifyMessage as boolean, notifyOffer: data.notifyOffer as boolean };
}

export default function LineConnectionCard() {
  const [view, setView] = useState<View>({ kind: 'loading' });
  useEffect(() => {
    let generation = 0, controller: AbortController | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => { generation++; controller?.abort(); clearTimeout(timer); };
    const load = (refresh = false) => {
      invalidate();
      const current = generation, request = new AbortController(); controller = request;
      if (refresh) setView({ kind: 'loading' });
      // 状態を読めないときに「未連携」と決めつけず、設定画面への入口は残す。
      timer = setTimeout(() => { if (current === generation) { generation++; request.abort(); setView({ kind: 'error' }); } }, 15000);
      void fetch('/api/line/settings', { method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: request.signal })
        .then(async response => { if (!response.ok) throw new Error('Connection unavailable'); return readConnection(await response.json()); })
        .then(connection => { if (current === generation && !request.signal.aborted) setView({ kind: 'ready', connection }); })
        .catch(() => { if (current === generation && !request.signal.aborted) setView({ kind: 'error' }); })
        .finally(() => { if (current === generation) clearTimeout(timer); });
    };
    // 戻る操作で連携前の表示が復元されても、古い応答を使わず読み直す。
    const restore = (event: PageTransitionEvent) => { if (event.persisted) load(true); };
    window.addEventListener('pagehide', invalidate); window.addEventListener('pageshow', restore);
    load();
    return () => { invalidate(); window.removeEventListener('pagehide', invalidate); window.removeEventListener('pageshow', restore); };
  }, []);

  // 受付前で、外す連携も無い人には入口を出さない。押しても進まない案内を並べないため。
  if (view.kind === 'loading' || (view.kind === 'ready' && !view.connection.enabled && !view.connection.linked)) return null;

  const status = view.kind === 'ready' ? view.connection : null;
  const badge = view.kind === 'error' ? '確認できません' : status?.linked ? '連携済み' : '未連携';
  const description = view.kind === 'error' ? '連携の状態を確認できません。通信を確認して、設定画面を開いてください。'
    : status?.linked ? (status.enabled ? 'LINEと連携済みです。ログインと、連携を外す手続きはこちらです。' : 'LINEは連携済みです。新しいログインは準備中です。連携を外す手続きはこちらからできます。')
    : !status?.canEnable ? 'いまの会員状態では、LINEと連携できません。設定画面でご確認ください。'
    : '今の会員登録はそのままに、LINEからログインできるようにします。次の画面で説明を読んでから連携します。';
  const notification = !status?.linked ? '' : !status.notificationsReady ? 'LINEへのお知らせは、まだ送っていません。'
    : status.notifyMessage || status.notifyOffer ? 'LINEのお知らせを受け取る設定があります。友だち未追加・ブロック中などは届かない場合があります。' : 'LINEへのお知らせはオフです。変更は設定画面で行います。';
  const label = status?.linked ? '連携の確認・解除' : status?.enabled && status.canEnable ? 'LINEを連携する' : view.kind === 'error' ? '設定画面で確認する' : 'LINE連携の設定を見る';
  return <section className={styles.card} aria-labelledby="mypage-line-title">
    <div className={styles.heading}><h2 id="mypage-line-title">LINE連携</h2><p className={styles.badge} role="status">{badge}</p></div>
    <p className={styles.description}>{description}</p>
    {notification && <p className={styles.notification}>{notification}</p>}
    <a className={styles.action} href="/settings/line">{label}<span aria-hidden="true">›</span></a>
    <p className={styles.note}>このボタンだけでは、連携やお知らせは始まりません。</p>
  </section>;
}
