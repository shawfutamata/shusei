'use client';

import { useMemo, useState } from 'react';
import BrandMark from '@/app/BrandMark';
import {
  formatJst, mailAudienceLabel, mailAudiences, mailStatusLabel, renderCampaignMail, type MailAudience,
} from '@/app/mail-render';
import './mail-admin.css';

type Counts = { active: number; line_unlinked: number; line_linked: number };
type Template = { id: string; name: string; subject: string; body: string; ctaLabel: string; ctaUrl: string };
type Campaign = {
  id: string; subject: string; body: string; ctaLabel: string; ctaUrl: string; audience: MailAudience;
  audienceLabel: string; status: string; scheduledAt: string; scheduledLabel: string; sentAt: string;
  targetCount: number; successCount: number; failureCount: number; skippedCount: number;
  createdBy: string; errorMessage: string;
};
type Overview = { templates: Template[]; campaigns: Campaign[]; counts: Counts };
type Recipient = { email: string; status: string; errorMessage: string; sentAt: string };
type Draft = { id: string; subject: string; body: string; ctaLabel: string; ctaUrl: string; audience: MailAudience; templateId: string; templateName: string };

const emptyDraft: Draft = { id: '', subject: '', body: '', ctaLabel: '', ctaUrl: '', audience: 'active', templateId: '', templateName: '' };
const links = [
  ['/admin?tab=analytics', 'ダッシュボード'],
  ['/admin?tab=members', '会員'],
  ['/admin/mail', 'メール配信'],
  ['/admin?tab=requests', '投稿'],
  ['/admin?tab=surveys', '例会アンケート'],
  ['/admin?tab=reports', '異議申立'],
  ['/admin?tab=ads', '広告'],
  ['/admin?tab=feedback', 'ご意見'],
  ['/admin?tab=backup', 'バックアップ'],
] as const;

export default function MailAdmin({ adminName, adminEmail, serviceName, initial }: {
  adminName: string; adminEmail: string; serviceName: string; initial: Overview;
}) {
  const [overview, setOverview] = useState<Overview | null>(initial);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [view, setView] = useState<'compose' | 'history'>('compose');
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [testTo, setTestTo] = useState(adminEmail);
  const [scheduleLocal, setScheduleLocal] = useState('');
  const [confirm, setConfirm] = useState<'' | 'send' | 'schedule'>('');
  const [detail, setDetail] = useState<{ id: string; recipients: Recipient[] } | null>(null);
  const [reschedule, setReschedule] = useState<Record<string, string>>({});

  async function load() {
    const response = await fetch('/api/admin/mail', { cache: 'no-store' });
    const data = await response.json() as Overview & { error?: string };
    if (!response.ok) throw new Error(data.error || '読み込めませんでした。');
    setOverview(data);
    return data;
  }

  const counts = overview?.counts ?? { active: 0, line_unlinked: 0, line_linked: 0 };
  const count = counts[draft.audience];
  const preview = useMemo(() => renderCampaignMail({
    subject: draft.subject || '（件名がここに出ます）',
    body: draft.body || '（本文がここに出ます）',
    ctaLabel: draft.ctaLabel,
    ctaUrl: draft.ctaUrl,
    unsubscribeUrl: 'https://tasuki.club/mail/unsubscribe',
    serviceName,
    settingsUrl: 'https://tasuki.club/settings/mail',
  }), [draft, serviceName]);

  async function post(body: Record<string, unknown>) {
    const response = await fetch('/api/admin/mail', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json() as Overview & { error?: string; id?: string; ok?: boolean; remaining?: number; success?: number; failure?: number; status?: string; to?: string; paused?: boolean };
    if (!response.ok) throw new Error(data.error || '操作できませんでした。');
    if (data.templates && data.campaigns && data.counts) setOverview(data);
    return data;
  }

  function payload() {
    return { id: draft.id, subject: draft.subject, body: draft.body, ctaLabel: draft.ctaLabel, ctaUrl: draft.ctaUrl, audience: draft.audience };
  }

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label); setError(''); setMessage('');
    try { await work(); } catch (reason) { setError(reason instanceof Error ? reason.message : '通信できませんでした。'); }
    finally { setBusy(''); }
  }

  function applyTemplate(template: Template) {
    setDraft({ ...draft, templateId: template.id, templateName: template.name, subject: template.subject, body: template.body, ctaLabel: template.ctaLabel, ctaUrl: template.ctaUrl });
    setView('compose'); setConfirm(''); setMessage(`「${template.name}」を読み込みました。このまま編集できます。`);
  }

  function editCampaign(campaign: Campaign) {
    setDraft({ id: campaign.id, subject: campaign.subject, body: campaign.body, ctaLabel: campaign.ctaLabel, ctaUrl: campaign.ctaUrl, audience: campaign.audience, templateId: '', templateName: '' });
    setScheduleLocal(''); setView('compose'); setConfirm('');
  }

  return <div className="admin-shell mail-admin">
    {menuOpen && <button className="admin-side-veil" aria-label="メニューを閉じる" onClick={() => setMenuOpen(false)} />}
    <aside className={`admin-side${menuOpen ? ' is-open' : ''}`}>
      <div className="admin-brand"><BrandMark className="admin-brand-mark" /><b>{serviceName} 管理</b></div>
      <nav className="admin-side-nav" aria-label="管理する対象">
        {links.map(([href, label]) => <a key={href} href={href} className={href === '/admin/mail' ? 'selected' : ''} onClick={() => setMenuOpen(false)}>
          <span>{label}</span>
        </a>)}
      </nav>
      <div className="admin-side-foot"><span>管</span><div><b>{adminName}</b><small>{adminEmail}</small></div></div>
    </aside>
    <main className="admin">
      <header className="admin-header">
        <button className="admin-menu-toggle" onClick={() => setMenuOpen(true)} aria-label="メニューを開く" aria-expanded={menuOpen}><span /><span /><span /></button>
        <div><h1>メール配信</h1><p>お知らせとメルマガを、有効な会員へ送ります。</p></div>
        <div className="admin-header-actions"><a className="admin-back-to-mypage" href="/admin?tab=analytics">管理ダッシュボードへ</a></div>
      </header>
      {error && <p className="mail-alert" role="alert">{error}</p>}
      {message && <p className="mail-ok" role="status">{message}</p>}
      <div className="mail-switch" role="tablist" aria-label="メール配信の画面">
        <button type="button" aria-pressed={view === 'compose'} onClick={() => setView('compose')}>作成</button>
        <button type="button" aria-pressed={view === 'history'} onClick={() => setView('history')}>履歴とテンプレート</button>
      </div>

      {view === 'compose' && <form className="mail-form" onSubmit={(event) => event.preventDefault()}>
        <label>テンプレートを読み込む
          <select value={draft.templateId} onChange={(event) => {
            const template = overview?.templates.find((item) => item.id === event.target.value);
            if (template) applyTemplate(template); else setDraft({ ...draft, templateId: '' });
          }}>
            <option value="">選ぶと、件名と本文が入ります</option>
            {overview?.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </select>
        </label>
        <div className="mail-row">
          <label>テンプレート名<input value={draft.templateName} onChange={(event) => setDraft({ ...draft, templateName: event.target.value })} placeholder="例：新機能のお知らせ" /></label>
          <div className="mail-actions" style={{ alignItems: 'end' }}>
            <button type="button" className="mail-secondary" disabled={busy !== ''} onClick={() => void run('template', async () => {
              const data = await post({ action: 'save-template', ...payload(), name: draft.templateName, id: draft.templateId });
              if (data.id) setDraft((current) => ({ ...current, templateId: data.id || current.templateId }));
              setMessage('テンプレートを保存しました。');
            })}>この文面をテンプレート保存</button>
          </div>
        </div>
        <label>件名<input value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} required maxLength={120} /></label>
        <label>本文<textarea value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} required maxLength={8000} placeholder="改行はそのままメールに反映されます。" /></label>
        <div className="mail-row">
          <label>案内ボタンの名前（空でも送れます）<input value={draft.ctaLabel} onChange={(event) => setDraft({ ...draft, ctaLabel: event.target.value })} maxLength={40} placeholder="例：LINE連携を設定する" /></label>
          <label>案内ボタンのリンク<input value={draft.ctaUrl} onChange={(event) => setDraft({ ...draft, ctaUrl: event.target.value })} placeholder="https://tasuki.club/settings/line" inputMode="url" /></label>
        </div>
        <fieldset className="mail-audiences">
          <legend>配信対象</legend>
          {mailAudiences.map((audience) => <label key={audience}>
            <input type="radio" name="audience" checked={draft.audience === audience} onChange={() => { setDraft({ ...draft, audience }); setConfirm(''); }} />
            <span>{mailAudienceLabel(audience)}（{counts[audience]}人）</span>
          </label>)}
        </fieldset>
        <p className="mail-count">いま送ると {count}人 です。</p>
        <p className="mail-note">配信を止めた方、退会・利用停止の方、メールアドレスの無い方には送りません。LINE登録でメール受け取りに同意していない方も除きます。</p>
        <section className="mail-preview" aria-label="メールのプレビュー">
          <h2>受信したときの見え方</h2>
          <div className="mail-preview-body" dangerouslySetInnerHTML={{ __html: preview.html }} />
        </section>
        <div className="mail-inline">
          <label>テスト送信先<input type="email" value={testTo} onChange={(event) => setTestTo(event.target.value)} /></label>
        </div>
        <div className="mail-actions">
          <button type="button" className="mail-secondary" disabled={busy !== ''} onClick={() => void run('draft', async () => {
            const data = await post({ action: 'save-draft', ...payload() });
            if (data.id) setDraft((current) => ({ ...current, id: data.id || current.id }));
            setMessage('下書きを保存しました。');
          })}>下書き保存</button>
          <button type="button" className="mail-secondary" disabled={busy !== ''} onClick={() => void run('test', async () => {
            await post({ action: 'send-test', ...payload(), to: testTo });
            setMessage(`${testTo} へ、[テスト] 付きで1通送りました。会員には届いていません。`);
          })}>テストを1通送る</button>
          <button type="button" className="mail-primary" disabled={busy !== '' || count === 0} onClick={() => void run('refresh', async () => { await load(); setConfirm('send'); })}>この内容で今すぐ配信</button>
        </div>
        <div className="mail-row">
          <label>予約する日時（日本時間）<input type="datetime-local" value={scheduleLocal} onChange={(event) => setScheduleLocal(event.target.value)} /></label>
          <div className="mail-actions" style={{ alignItems: 'end' }}>
            <button type="button" className="mail-secondary" disabled={busy !== '' || !scheduleLocal} onClick={() => void run('refresh', async () => { await load(); setConfirm('schedule'); })}>この日時で予約する</button>
          </div>
        </div>
        {confirm && <section className="mail-confirm" aria-label="配信の確認">
          <h2>{confirm === 'send' ? 'この内容で送信します' : 'この内容で予約します'}</h2>
          <p>件名：{draft.subject || '（未入力）'}</p>
          <p>対象：{mailAudienceLabel(draft.audience)} {count}人</p>
          {confirm === 'schedule' && <p>日時：{scheduleLocal.replace('T', ' ')}（日本時間）。送る直前に、もう一度対象を数えます。</p>}
          {confirm === 'send' && <p>送信したメールは取り消せません。宛先には1通ずつ送り、他の会員のメールアドレスは見えません。</p>}
          <div className="mail-actions">
            <button type="button" className="mail-primary" disabled={busy !== '' || (confirm === 'send' && count === 0)} onClick={() => void run(confirm, async () => {
              if (confirm === 'schedule') {
                const data = await post({ action: 'schedule', ...payload(), scheduledLocal: scheduleLocal });
                if (data.id) setDraft((current) => ({ ...current, id: data.id || current.id }));
                setConfirm(''); setMessage('予約しました。日時の変更と取り消しは、履歴からできます。'); setView('history');
                return;
              }
              let currentId = draft.id;
              let remaining = 1;
              let guard = 0;
              let last = '';
              while (remaining > 0 && guard < 25) {
                const data = await post({ action: 'send-now', ...payload(), id: currentId, confirm: true, expectedCount: count });
                currentId = data.id || currentId;
                remaining = Number(data.remaining ?? 0);
                last = `成功 ${data.success ?? 0}件、失敗 ${data.failure ?? 0}件、残り ${remaining}件`;
                guard += 1;
                if (data.paused || (data.status === 'failed' && remaining === 0)) break;
              }
              setDraft((current) => ({ ...current, id: currentId }));
              setConfirm('');
              setMessage(remaining > 0 ? `${last}。続きは「履歴とテンプレート」の「続きを送る」から送れます。` : `送信が完了しました。${last}`);
              setView('history');
            })}>{confirm === 'send' ? '送信する' : '予約する'}</button>
            <button type="button" className="mail-quiet" onClick={() => setConfirm('')}>戻る</button>
          </div>
        </section>}
      </form>}

      {view === 'history' && <div className="mail-history">
        <div className="mail-actions">
          <button type="button" className="mail-secondary" disabled={busy !== ''} onClick={() => void run('process', async () => {
            const response = await fetch('/api/admin/mail-campaigns/process-scheduled', { method: 'POST' });
            const data = await response.json().catch(() => ({})) as { error?: string };
            if (!response.ok) throw new Error(data.error || '予約を確認できませんでした。');
            await load();
            setMessage('予約の時刻を過ぎたメールと、送信中の続きを確認しました。');
          })}>予約を確認して送る</button>
        </div>
        <p className="mail-note">予約は日本時間です。自動で送るには、15分ごとの実行（GitHub Actions または Cloudflare Cron）から同じ確認を呼びます。それまでは、このボタンでも送れます。</p>
        <div className="mail-table-wrap">
          <table className="mail-table">
            <thead><tr><th>件名</th><th>状態</th><th>対象</th><th>結果</th><th>操作</th></tr></thead>
            <tbody>
              {overview?.campaigns.length ? overview.campaigns.map((campaign) => <tr key={campaign.id}>
                <td><b>{campaign.subject}</b><span className="mail-when">{campaign.scheduledLabel || '日時の指定なし'}</span><span className="mail-when">{campaign.createdBy}</span></td>
                <td>{mailStatusLabel(campaign.status)}{campaign.errorMessage && <><br />{campaign.errorMessage}</>}</td>
                <td>{campaign.audienceLabel}<br />{campaign.targetCount ? `${campaign.targetCount}人` : '未確定'}</td>
                <td>成功 {campaign.successCount} / 失敗 {campaign.failureCount} / 対象外 {campaign.skippedCount}</td>
                <td className="mail-ops">
                  {(campaign.status === 'draft' || campaign.status === 'scheduled') && <button type="button" className="mail-secondary" onClick={() => editCampaign(campaign)}>編集</button>}
                  <button type="button" className="mail-secondary" onClick={() => void run('detail', async () => {
                    const response = await fetch(`/api/admin/mail/campaigns/${campaign.id}`);
                    const data = await response.json() as { recipients?: Recipient[]; error?: string };
                    if (!response.ok) throw new Error(data.error || '詳細を読み込めませんでした。');
                    setDetail({ id: campaign.id, recipients: data.recipients ?? [] });
                  })}>宛先を見る</button>
                  <button type="button" className="mail-quiet" onClick={() => void run('copy', async () => {
                    const data = await post({ action: 'copy', id: campaign.id });
                    const copied = data.campaigns?.find((item) => item.id === data.id);
                    if (copied) editCampaign(copied);
                    setMessage('同じ内容の下書きを作りました。');
                  })}>下書きにコピー</button>
                  {campaign.status === 'scheduled' && <div className="mail-reschedule">
                    <label>日時を変更<input type="datetime-local" value={reschedule[campaign.id] ?? ''} onChange={(event) => setReschedule({ ...reschedule, [campaign.id]: event.target.value })} /></label>
                    <span>
                      <button type="button" className="mail-secondary" disabled={!reschedule[campaign.id]} onClick={() => void run('reschedule', async () => {
                        await post({ action: 'reschedule', id: campaign.id, scheduledLocal: reschedule[campaign.id] });
                        setMessage('予約日時を変更しました。');
                      })}>日時を保存</button>
                      <button type="button" className="mail-quiet" onClick={() => void run('cancel', async () => { await post({ action: 'cancel', id: campaign.id }); setMessage('予約を取り消しました。'); })}>予約を取り消す</button>
                    </span>
                  </div>}
                  {(campaign.status === 'sending' || campaign.status === 'failed') && <button type="button" className="mail-primary" onClick={() => void run('continue', async () => {
                    await post({ action: 'send-now', id: campaign.id, subject: campaign.subject, body: campaign.body, ctaLabel: campaign.ctaLabel, ctaUrl: campaign.ctaUrl, audience: campaign.audience, confirm: true, expectedCount: campaign.targetCount });
                    setMessage('送信の続きを行いました。');
                  })}>続きを送る</button>}
                </td>
              </tr>) : <tr><td colSpan={5}>まだ配信履歴はありません。作成画面で下書きを保存できます。</td></tr>}
            </tbody>
          </table>
        </div>
        {detail && <section aria-label="宛先ごとの状態">
          <h2>宛先ごとの状態</h2>
          <div className="mail-table-wrap">
            <table className="mail-table">
              <thead><tr><th>メールアドレス</th><th>状態</th><th>送信日時</th><th>メモ</th></tr></thead>
              <tbody>
                {detail.recipients.length ? detail.recipients.map((row) => <tr key={`${row.email}-${row.sentAt}`}>
                  <td>{row.email}</td><td>{mailStatusLabel(row.status)}</td><td>{formatJst(row.sentAt)}</td><td>{row.errorMessage}</td>
                </tr>) : <tr><td colSpan={4}>まだ宛先はありません。送信または予約の時刻になると、ここに並びます。</td></tr>}
              </tbody>
            </table>
          </div>
        </section>}
        <section className="mail-section" aria-labelledby="template-heading">
          <h2 id="template-heading">テンプレート</h2>
          <p className="mail-note">よく使う文面を残しておけます。読み込むと作成画面に入り、そこから編集して保存し直せます。</p>
          <div className="mail-table-wrap">
            <table className="mail-table">
              <thead><tr><th>名前</th><th>件名</th><th>操作</th></tr></thead>
              <tbody>
                {overview?.templates.map((template) => <tr key={template.id}>
                  <td>{template.name}</td>
                  <td>{template.subject}</td>
                  <td>
                    <button type="button" className="mail-secondary" onClick={() => applyTemplate(template)}>読み込む</button>
                    <button type="button" className="mail-quiet" onClick={() => void run('delete-template', async () => {
                      await post({ action: 'delete-template', id: template.id });
                      setMessage('テンプレートを削除しました。');
                    })}>削除</button>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>
      </div>}
    </main>
  </div>;
}
