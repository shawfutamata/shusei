import { env } from 'cloudflare:workers';
import BrandMark from './BrandMark';
import LegalLinks from './LegalLinks';
import { memberLoginPath } from './auth-return';
import { jstDate } from './gacha';

// Only deliberately curated mail teasers may appear before sign-in.
// Never render the stored post, member name, contact details, or attachments here.
const teasers = new Map([
  ['3ae7b3cf-b3f4-4553-a743-75a5813debf1', {
    expectedTitle: '家具の組み立て、解体承ります',
    headline: '家具の組み立て・解体を1点から相談できます',
    summary: '東京都で、家具の組み立てや解体を相談できる案件です。',
    kind: '仕事を探す',
  }],
]);

export async function getPublicRequestTeaser(id: string) {
  const teaser = teasers.get(id);
  if (!teaser || !env.DB) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT 1 AS found FROM requests WHERE id = ? AND title = ? AND status = 'open' AND deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND deadline >= ? LIMIT 1",
    ).bind(id, teaser.expectedTitle, jstDate()).first<{ found: number }>();
    if (!row?.found) return null;
    return { headline: teaser.headline, summary: teaser.summary, kind: teaser.kind };
  } catch {
    return null;
  }
}

export function RequestPublicPreview({ teaser, requestPath }: {
  teaser: { headline: string; summary: string; kind: string };
  requestPath: string;
}) {
  return <main className="signin-page">
    <section className="signin-card" aria-labelledby="request-preview-title">
      <BrandMark />
      <p className="eyebrow">案件の概要 · {teaser.kind}</p>
      <h1 id="request-preview-title">{teaser.headline}</h1>
      <p>{teaser.summary}</p>
      <p>投稿者情報や募集条件を確認するにはログインしてください。</p>
      <p><a href={memberLoginPath(requestPath)} style={{
        display: 'inline-flex', padding: '12px 18px', background: '#174a9e',
        color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 700,
      }}>ログインして詳細を見る</a></p>
      <small>ログイン後、この案件の詳細が開きます。</small>
      <LegalLinks />
    </section>
  </main>;
}
