import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { deleteMemberAd, updateAdSlot, withdrawAd } from '@/db/data';
import { readAdContent } from '@/app/ad-upload';
import { industryGroups } from '@/app/industry-options';

// 買った枠の中身を入れ替える。タイトル・説明文・リンク・画像・業種。
// 掲載が終わった自分の枠も直せる。期間の延長は /extend で別に扱う（枠の空きを数え直すため）。
// 他人の枠・停止した枠・削除した枠は updateAdSlot が断る。
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;

  const form = await request.formData();
  const parsed = await readAdContent(form);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  if (form.has('industry')) {
    const industryRaw = String(form.get('industry') ?? '').trim();
    if (industryRaw && !industryGroups.some((group) => group.name === industryRaw)) {
      return NextResponse.json({ error: '届けたい業種をお選びください。' }, { status: 400 });
    }
    parsed.content.industry = industryRaw;
  }

  try {
    await updateAdSlot(gate.user.userId, id, parsed.content);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '保存できませんでした。' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

// 掲載を途中で取り下げる。**戻せない。** 空いた枠はすぐ次の人が押さえられる。
// お金と無料券は返らない（app/api/ads/checkout と同じで、返金はStripe側の判断）。
// ?remove=1 のときは、自分の投稿一覧から消す。行は残して成果の記録を守る。
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const remove = new URL(request.url).searchParams.get('remove') === '1';
  try {
    if (remove) await deleteMemberAd(gate.user.userId, id);
    else await withdrawAd(gate.user.userId, id);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : (remove ? '削除できませんでした。' : '取り下げられませんでした。') }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
