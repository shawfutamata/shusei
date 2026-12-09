import { env } from 'cloudflare:workers';
import { getPublicRequestTeaser } from '@/app/request-public-preview';
import { approvedPreviewPhotoFor, publicPreviewJpeg } from '@/app/request-preview-photo-policy';

const notFound = () => new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const teaser = await getPublicRequestTeaser(id);
    if (!teaser?.photo || !env.AVATARS) return notFound();
    const photo = approvedPreviewPhotoFor(id, teaser.photo.version, 1);
    if (!photo) return notFound();
    const object = await env.AVATARS.get(`request-images/${id}`);
    if (!object || object.size <= 0 || object.size > 2_000_000 || object.httpMetadata?.contentType !== 'image/jpeg') return notFound();
    const bytes = await object.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== photo.sha256) return notFound();
    const publicJpeg = publicPreviewJpeg(new Uint8Array(bytes));
    if (!publicJpeg || (await getPublicRequestTeaser(id))?.photo?.version !== photo.imageVersion) return notFound();
    return new Response(publicJpeg, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, noimageindex' } });
  } catch {
    return notFound();
  }
}
