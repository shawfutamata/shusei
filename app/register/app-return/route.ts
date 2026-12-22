import { NextResponse } from 'next/server';
import { isMobileAppState, mobileAuthError, mobileAuthLocation } from '@/app/mobile-oauth';
import { serviceName } from '@/app/brand';

export const dynamic = 'force-dynamic';

/** LINE内ブラウザ向け。カスタムURLスキームが自動で開かなくても、同じ戻り先をボタンで開ける。 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const state = query.get('state') ?? '';
  const code = query.get('code') ?? '';
  const error = query.get('error') ?? '';
  let appUrl = '';
  try {
    if (!isMobileAppState(state)) throw new Error('invalid');
    if (code) {
      if (!isMobileAppState(code) || error) throw new Error('invalid');
      appUrl = mobileAuthLocation({ code, state });
    } else {
      appUrl = mobileAuthLocation({ error: mobileAuthError(error || 'failed'), state });
    }
  } catch {
    appUrl = '';
  }
  const failed = Boolean(error) || !code;
  const title = appUrl ? (failed ? '登録を完了できませんでした' : '登録が完了しました') : 'アプリへ戻れませんでした';
  const lead = appUrl
    ? (failed
      ? 'TASUKIアプリへ戻って、もう一度お試しください。戻らないときは、下のボタンを押してください。'
      : 'TASUKIアプリへ戻ります。戻らないときは、下の青いボタンを押してください。')
    : 'お手数ですが、TASUKIアプリに戻り、新規登録からやり直してください。';
  const button = appUrl
    ? `<a class="tasuki-app-return-button" href="${escapeHtml(appUrl)}">TASUKIアプリを開く</a>`
    : '';
  const redirect = appUrl
    ? `<script>try{location.replace(${JSON.stringify(appUrl)})}catch(e){}</script>`
    : '';
  const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>${escapeHtml(title)} | ${escapeHtml(serviceName)}</title>
  <style>
    body{margin:0;background:#fff;color:#171c22;font-family:sans-serif}
    main{box-sizing:border-box;width:min(100%,430px);margin:0 auto;padding:28px 22px 48px;min-height:100svh}
    header{padding:0 0 12px;border-bottom:3px solid #126bc3}
    header strong{font-size:28px;letter-spacing:.04em}
    h1{margin:28px 0 12px;font-size:28px;line-height:1.35}
    p{margin:0 0 28px;font-size:17px;line-height:1.7;color:#243140}
    .tasuki-app-return-button{display:flex;align-items:center;justify-content:center;min-height:64px;padding:12px 16px;border-radius:10px;background:#126bc3;color:#fff;font-size:20px;font-weight:800;text-decoration:none}
  </style>
</head>
<body>
  <main>
    <header><strong>${escapeHtml(serviceName)}</strong></header>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(lead)}</p>
    ${button}
  </main>
  ${redirect}
</body>
</html>`;
  return new NextResponse(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character));
}
