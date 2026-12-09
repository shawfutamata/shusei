import { env } from 'cloudflare:workers';
import BrandMark from './BrandMark';
import { serviceName } from './brand';
import LegalLinks from './LegalLinks';
import { memberLoginPath } from './auth-return';
import { jstDate } from './gacha';
import { approvedPreviewPhotoFor } from './request-preview-photo-policy';

// Only deliberately curated mail teasers may appear before sign-in.
// Render only explicit public copy. Never pull profile names, contacts, or full posts from the member data.
type CuratedTeaser = { expectedTitle: string; headline: string; summary: string; kind: string; posterLabelEnv?: "PUBLIC_FURNITURE_TEASER_POSTER" };
const teasers = new Map<string, CuratedTeaser>([
  ['3ae7b3cf-b3f4-4553-a743-75a5813debf1', {
    expectedTitle: '家具の組み立て、解体承ります',
    headline: '家具の組み立て・解体を1点から相談できます',
    summary: '東京都で、家具の組み立てや解体を相談できる案件です。',
    kind: '仕事を探す',
    posterLabelEnv: 'PUBLIC_FURNITURE_TEASER_POSTER',
  }],
]);

export async function getPublicRequestTeaser(id: string) {
  const teaser = teasers.get(id);
  if (!teaser || !env.DB) return null;
  try {
    const row = await env.DB.prepare(
      "SELECT image_version AS imageVersion, image_count AS imageCount FROM requests WHERE id = ? AND title = ? AND status = 'open' AND deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND deadline >= ? LIMIT 1",
    ).bind(id, teaser.expectedTitle, jstDate()).first<{ imageVersion: number; imageCount: number }>();
    if (!row) return null;
    // Runtime-only, explicitly approved label for this specific teaser; no member profile reads.
    const configuredLabel = teaser.posterLabelEnv
      ? (env as typeof env & { PUBLIC_FURNITURE_TEASER_POSTER?: string })[teaser.posterLabelEnv]?.trim()
      : undefined;
    const posterLabel = configuredLabel && configuredLabel.length <= 100 ? configuredLabel : undefined;
    const photo = approvedPreviewPhotoFor(id, row.imageVersion, row.imageCount);
    return { headline: teaser.headline, summary: teaser.summary, kind: teaser.kind, posterLabel,
      photo: photo ? { src: `/api/request-preview-image/${encodeURIComponent(id)}`, alt: photo.alt, version: photo.imageVersion } : null };
  } catch {
    return null;
  }
}

export function RequestPublicPreview({ teaser, requestPath }: {
  teaser: { headline: string; summary: string; kind: string; posterLabel?: string; photo?: { src: string; alt: string } | null };
  requestPath: string;
}) {
  return <>
    <header style={{ background: '#fff', borderBottom: '1px solid var(--line)' }}>
      <div className="mobile-brand" style={{ width: 'min(100%, 680px)', minHeight: 61, margin: 'auto', padding: '0 18px', display: 'flex', alignItems: 'center', gap: 9 }}>
        <BrandMark /><b>{serviceName}</b>
      </div>
    </header>
    <main style={{ width: 'min(100%, 680px)', margin: '0 auto', padding: 'clamp(16px, 4vw, 28px) 14px 28px', boxSizing: 'border-box' }}>
      <article className="need-detail" aria-labelledby="request-preview-title" style={{ padding: 'clamp(18px, 5vw, 28px)', background: '#fff', border: '1px solid var(--line)', borderRadius: 18 }}>
        <header style={{ marginBottom: 18, paddingBottom: 13, borderBottom: '1px solid var(--line)' }}>
          <p style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>案件の詳細</p>
        </header>
        <div className="card-topline">
          <span className={`kind ${teaser.kind === '仕事を探す' ? 'collab' : 'project'}`}>{teaser.kind}</span>
        </div>
        <h1 id="request-preview-title" style={{ margin: '12px 0 9px', fontSize: 'clamp(21px, 5.4vw, 25px)', lineHeight: 1.5, overflowWrap: 'anywhere' }}>{teaser.headline}</h1>
        {teaser.posterLabel && <p style={{ margin: '0 0 10px', color: '#56657a', fontSize: 14, overflowWrap: 'anywhere' }}>投稿者：{teaser.posterLabel}</p>}
        {teaser.photo && (
          // This route serves only the poster-approved version with metadata removed.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="need-photo" src={teaser.photo.src} alt={teaser.photo.alt} decoding="async" />
        )}
        <p>{teaser.summary}</p>
        <section aria-labelledby="request-member-details" style={{ marginTop: 22, padding: 15, borderRadius: 11, background: '#f5f8fc' }}>
          <h2 id="request-member-details" style={{ margin: '0 0 5px', fontSize: 14 }}>会員限定の詳細</h2>
          <p style={{ margin: '0 0 13px', fontSize: 13, lineHeight: 1.65, color: '#56657a' }}>{teaser.posterLabel ? '詳しい募集条件を確認するにはログインしてください。' : '投稿者情報や募集条件を確認するにはログインしてください。'}</p>
          <a className="submit-button" href={memberLoginPath(requestPath)} style={{ width: '100%', minHeight: 46, display: 'flex', justifyContent: 'center', alignItems: 'center', boxSizing: 'border-box', padding: '9px 12px', textAlign: 'center', textDecoration: 'none' }}>ログインして詳細を見る</a>
        </section>
      </article>
      <footer style={{ marginTop: 18 }}><LegalLinks /></footer>
    </main>
  </>;
}

