/** お知らせ・メルマガの文面。ブラウザのプレビューと送信の両方で同じ関数を使う。 */

export const mailAudiences = ['active', 'line_unlinked', 'line_linked'] as const;
export type MailAudience = (typeof mailAudiences)[number];

export type MailDraft = {
  subject: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  audience: MailAudience;
};

export function mailAudienceLabel(audience: string) {
  if (audience === 'line_unlinked') return 'LINE未連携の有効会員';
  if (audience === 'line_linked') return 'LINE連携済みの有効会員';
  return '有効会員全員';
}

export function mailStatusLabel(status: string) {
  const labels: Record<string, string> = {
    draft: '下書き',
    scheduled: '予約済み',
    sending: '送信中',
    sent: '送信済み',
    failed: '失敗',
    canceled: '取り消し',
    pending: '未送信',
    skipped: '対象外',
  };
  return labels[status] || status;
}

/** 配信対象。有効会員だけ。配信停止・退会・利用停止・メールの無い人は入れない。 */
export function audienceFilterSql(audience: MailAudience) {
  const eligible = `
    m.email <> ''
    AND m.mail_on_newsletter = 1
    AND m.membership_status = 'active'
    AND (m.membership_source <> 'line_signup' OR EXISTS (
      SELECT 1 FROM line_data_origins l WHERE l.member_id = m.id AND l.email_notice_consent = 1
    ))
    AND NOT EXISTS (
      SELECT 1 FROM line_data_origins l
      WHERE l.member_id = m.id AND l.email_from_line = 1 AND l.email_notice_consent = 0
    )`;
  if (audience === 'line_unlinked') {
    return `${eligible} AND NOT EXISTS (SELECT 1 FROM line_accounts a WHERE a.member_id = m.id)`;
  }
  if (audience === 'line_linked') {
    return `${eligible} AND EXISTS (SELECT 1 FROM line_accounts a WHERE a.member_id = m.id)`;
  }
  return eligible;
}

export function isMailAudience(value: unknown): value is MailAudience {
  return value === 'active' || value === 'line_unlinked' || value === 'line_linked';
}

export function cleanMailDraft(input: {
  subject?: unknown; body?: unknown; ctaLabel?: unknown; ctaUrl?: unknown; audience?: unknown;
}): MailDraft {
  const subject = text(input.subject).replace(/[\r\n]+/g, ' ');
  const body = text(input.body).replace(/\r\n/g, '\n');
  const ctaLabel = text(input.ctaLabel);
  const ctaUrl = text(input.ctaUrl);
  if (!subject || subject.length > 120) throw new Error('件名は1文字以上120文字以内で入力してください。');
  if (!body.trim() || body.length > 8000) throw new Error('本文は1文字以上8000文字以内で入力してください。');
  if (ctaLabel.length > 40) throw new Error('ボタンの名前は40文字以内にしてください。');
  if (ctaUrl && !isHttpsUrl(ctaUrl)) throw new Error('ボタンのリンクは https:// で始まるアドレスにしてください。');
  if (Boolean(ctaLabel) !== Boolean(ctaUrl)) throw new Error('案内ボタンは、ボタンの名前とリンクの両方を入れるか、両方とも空にしてください。');
  if (!isMailAudience(input.audience)) throw new Error('配信対象を選んでください。');
  return { subject, body: body.trim(), ctaLabel, ctaUrl, audience: input.audience };
}

export function cleanTemplateName(value: unknown) {
  const name = text(value);
  if (!name || name.length > 40) throw new Error('テンプレート名は1文字以上40文字以内で入力してください。');
  return name;
}

export function isHttpsUrl(value: string) {
  if (value.length > 500 || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function parseJstDateTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return '';
  const [, year, month, day, hour, minute] = match;
  const utc = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:00+09:00`);
  if (Number.isNaN(utc)) return '';
  return new Date(utc).toISOString();
}

export function formatJst(iso: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}年${get('month')}月${get('day')}日 ${get('hour')}:${get('minute')}（日本時間）`;
}

export function isoToJstInput(iso: string) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function escapeMailHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] || character);
}

export function renderCampaignMail(input: {
  subject: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  unsubscribeUrl: string;
  serviceName: string;
  settingsUrl: string;
}) {
  const subject = escapeMailHtml(input.subject);
  const body = escapeMailHtml(input.body).replace(/\n/g, '<br>');
  const button = input.ctaLabel && input.ctaUrl && isHttpsUrl(input.ctaUrl)
    ? `<p><a href="${escapeMailHtml(input.ctaUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#0f5fc4;color:#ffffff;text-decoration:none;font-weight:700">${escapeMailHtml(input.ctaLabel)}</a></p>`
    : '';
  const html = `<div style="font-family:Arial,sans-serif;color:#15213a;line-height:1.8">`
    + `<h2 style="font-size:18px;margin:0 0 16px">${subject}</h2>`
    + `<div style="font-size:16px">${body}</div>`
    + button
    + `<p style="margin-top:28px;color:#6b7d95;font-size:12px;line-height:1.7">このメールは${escapeMailHtml(input.serviceName)}の有効会員にお送りしています。<br>`
    + `お知らせ・メルマガが不要な場合は、<a href="${escapeMailHtml(input.unsubscribeUrl)}" style="color:#0f5fc4">配信を停止する</a>から停止できます。<br>`
    + `ログインできる方は、<a href="${escapeMailHtml(input.settingsUrl)}" style="color:#0f5fc4">メール配信設定</a>からも変更できます。</p>`
    + `</div>`;
  const text = [
    input.subject,
    '',
    input.body,
    input.ctaLabel && input.ctaUrl ? `\n${input.ctaLabel}: ${input.ctaUrl}` : '',
    '',
    `このメールは${input.serviceName}の有効会員にお送りしています。`,
    `配信を停止する: ${input.unsubscribeUrl}`,
    `メール配信設定: ${input.settingsUrl}`,
  ].join('\n');
  return { html, text };
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid');
  const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function signUnsubscribeToken(memberId: string, pepper: string) {
  if (!memberId || memberId.length > 80 || !pepper) throw new Error('配信停止リンクを作れませんでした。');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`tasuki-mail-unsub:v1:${memberId}`)));
  return `${bytesToBase64Url(new TextEncoder().encode(memberId))}.${bytesToBase64Url(signature)}`;
}

export async function readUnsubscribeToken(token: string, pepper: string) {
  const dot = token.indexOf('.');
  if (dot <= 0 || token.indexOf('.', dot + 1) !== -1 || !pepper) return '';
  try {
    const memberId = new TextDecoder().decode(base64UrlToBytes(token.slice(0, dot)));
    if (!memberId || memberId.length > 80) return '';
    const expected = await signUnsubscribeToken(memberId, pepper);
    const actual = token.slice(dot + 1);
    const expectedSig = expected.slice(expected.indexOf('.') + 1);
    if (actual.length !== expectedSig.length) return '';
    let difference = 0;
    for (let index = 0; index < actual.length; index += 1) difference |= actual.charCodeAt(index) ^ expectedSig.charCodeAt(index);
    return difference === 0 ? memberId : '';
  } catch {
    return '';
  }
}

/** 配信停止のPOST。確認のないPOSTでは止めない（メールの自動巡回対策）。 */
export function readUnsubscribeBody(contentType: string, raw: string, queryToken = '') {
  let token = queryToken;
  let confirm = false;
  let oneClick = false;
  if (contentType.includes('application/json')) {
    const body = JSON.parse(raw) as { token?: unknown; confirm?: unknown };
    if (typeof body.token === 'string') token = body.token;
    confirm = body.confirm === true;
  } else {
    const params = new URLSearchParams(raw);
    token = token || params.get('token') || '';
    oneClick = params.get('List-Unsubscribe') === 'One-Click';
    confirm = oneClick || params.get('confirm') === 'stop';
  }
  return { token: token.trim(), confirm, oneClick };
}
