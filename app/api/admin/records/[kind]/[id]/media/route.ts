import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { AdminMediaError, listAdminMedia, mediaHeaders, mediaKind, mutateAdminMedia, readAdminMedia } from '@/db/admin-record-media';
import { AdminAuditUnavailable, withAdminRecordAudit } from '@/db/admin-record-audit';

type Context = { params: Promise<{ kind: string; id: string }> };

function errorResponse(error: unknown) {
  const message = error instanceof AdminMediaError || error instanceof AdminAuditUnavailable ? error.message : '添付の処理ができませんでした。詳細を開き直して変更済みか確認してください。';
  const status = error instanceof AdminMediaError ? error.status : error instanceof AdminAuditUnavailable ? 503 : 500;
  return NextResponse.json({ error: message }, { status, headers: { 'cache-control': 'private, no-store' } });
}

export async function GET(request: Request, context: Context) {
  if (!await getReadOnlyAdmin()) return errorResponse(new AdminMediaError('見つかりませんでした。', 404));
  const { kind, id } = await context.params;
  const slot = new URL(request.url).searchParams.get('slot');
  try {
    return slot
      ? await readAdminMedia(mediaKind(kind), id, slot, request.headers.get('range'))
      : NextResponse.json(await listAdminMedia(mediaKind(kind), id), { headers: mediaHeaders });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, context: Context) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return errorResponse(new AdminMediaError('見つかりませんでした。', 404));
  const bytes = Number(request.headers.get('content-length') ?? '0');
  if (bytes > 13 * 1024 * 1024) return errorResponse(new AdminMediaError('ファイルが大きすぎます。', 413));
  const { kind, id } = await context.params;
  try {
    const k = mediaKind(kind);
    const form = await request.formData().catch(() => { throw new AdminMediaError('ファイルを確認してください。'); });
    const slot = String(form.get('slot') ?? '');
    const revision = String(form.get('revision') ?? '');
    return NextResponse.json(await withAdminRecordAudit({ actorId: admin.userId, operation: 'media_replace', kind, recordId: id },
      () => mutateAdminMedia(k, id, slot, revision, form)), { headers: mediaHeaders });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request, context: Context) {
  const admin = await getReadOnlyAdmin();
  if (!admin) return errorResponse(new AdminMediaError('見つかりませんでした。', 404));
  const { kind, id } = await context.params;
  try {
    const k = mediaKind(kind);
    const input = await request.json().catch(() => null) as { confirm?: unknown; slot?: unknown; revision?: unknown } | null;
    if (input?.confirm !== true || typeof input.slot !== 'string' || typeof input.revision !== 'string') {
      throw new AdminMediaError('削除内容を確認してください。');
    }
    const { slot, revision } = input;
    return NextResponse.json(await withAdminRecordAudit({ actorId: admin.userId, operation: 'media_delete', kind, recordId: id },
      () => mutateAdminMedia(k, id, slot, revision)), { headers: mediaHeaders });
  } catch (error) { return errorResponse(error); }
}
