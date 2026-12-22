import { NextResponse } from 'next/server';
import { getMobileBearerToken, requireActiveMember } from '@/app/app-auth';
import { adsFreeNow, freeCampaign } from '@/app/campaign';
import { adSlotTotalYen } from '@/app/plan-catalog';
import { AD_MAX_DAYS_ALL, adDiscountRate } from '@/app/rank-perks';
import { placementName } from '@/app/ad-options';
import { adSlotConfigured, stripeClient } from '@/app/stripe';
import {
  extendAdSlot, getMemberRank, getStripeLink, previewAdExtend,
  releaseAdExtend, saveAdSlotSession, saveStripeCustomer,
} from '@/db/data';

// 自分の掲載中・掲載予定の広告について、延ばせる日数と空きを返す。
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  try {
    return NextResponse.json(await previewAdExtend(gate.user.userId, id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '延長できる日数を確認できませんでした。' }, { status: 400 });
  }
}

// 掲載終了日を延ばす。空き枠が足りないとき・他人の広告はサーバー側で断る。
// アプリからはキャンペーン中の無料延長だけ受け付ける（決済はWeb専用）。
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const { id } = await context.params;
  const mobile = Boolean(await getMobileBearerToken());
  const adsFree = adsFreeNow();

  const body = await request.json().catch(() => null) as { extraDays?: number; cancel?: boolean } | null;
  if (body?.cancel) {
    try {
      const preview = await previewAdExtend(gate.user.userId, id);
      await releaseAdExtend(preview.id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : '延長を取り消せませんでした。' }, { status: 400 });
    }
  }

  if (mobile && !adsFree) {
    return NextResponse.json({ error: '現在、アプリでは掲載期間の延長を受け付けていません。' }, { status: 403 });
  }

  const extraDays = Number(body?.extraDays);
  if (!Number.isInteger(extraDays) || extraDays < 1 || extraDays > AD_MAX_DAYS_ALL) {
    return NextResponse.json({ error: `延長できるのは1日から${AD_MAX_DAYS_ALL}日までです。` }, { status: 400 });
  }

  let preview;
  try {
    preview = await previewAdExtend(gate.user.userId, id);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'この広告は延長できません。' }, { status: 400 });
  }
  if (!preview.canExtend) return NextResponse.json({ error: preview.reason }, { status: 409 });
  if (extraDays > preview.extraDaysMax) {
    return NextResponse.json({ error: `延長できるのは1日から${preview.extraDaysMax}日までです。` }, { status: 409 });
  }

  const { level } = await getMemberRank(gate.user.userId);
  const chargeYen = adsFree ? 0 : adSlotTotalYen(preview.placement, extraDays, adDiscountRate(level));
  const free = chargeYen <= 0;

  if (free) {
    try {
      const result = await extendAdSlot(gate.user.userId, id, extraDays, 0, false);
      return NextResponse.json({
        free: true,
        endDate: result.endDate,
        extraDays: result.extraDays,
        message: adsFree
          ? `掲載期間を${extraDays}日延長しました。${freeCampaign.name}のため、お支払いはありません。`
          : `掲載期間を${extraDays}日延長しました。`,
      });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : '延長できませんでした。' }, { status: 409 });
    }
  }

  if (!adSlotConfigured()) {
    return NextResponse.json({ error: '掲載期間の延長はまだ受け付けていません。運営窓口へお問い合わせください。' }, { status: 503 });
  }

  try {
    await extendAdSlot(gate.user.userId, id, extraDays, chargeYen, true);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '延長できませんでした。' }, { status: 409 });
  }

  try {
    return await createExtendCheckout(gate.user.userId, gate.user.email, gate.user.displayName, id, preview.placement, preview.endDate, extraDays, chargeYen, new URL(request.url).origin);
  } catch (error) {
    await releaseAdExtend(id).catch(() => undefined);
    console.error('ad extend checkout failed', error);
    return NextResponse.json({ error: 'お支払い画面を開けませんでした。時間をおいてお試しください。' }, { status: 502 });
  }
}

async function createExtendCheckout(memberId: string, userEmail: string, userName: string, slotId: string, placement: string, currentEndDate: string, extraDays: number, chargeYen: number, origin: string) {
  const stripe = stripeClient();
  const link = await getStripeLink(memberId);
  let customerId = link.customerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: link.email || userEmail,
      name: link.displayName || userName,
      metadata: { memberId },
    });
    customerId = customer.id;
    await saveStripeCustomer(memberId, customerId);
  }

  const newEndDate = (() => {
    const moved = new Date(`${currentEndDate}T00:00:00Z`);
    moved.setUTCDate(moved.getUTCDate() + extraDays);
    return moved.toISOString().slice(0, 10);
  })();

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer: customerId,
    line_items: [{
      price_data: {
        currency: 'jpy',
        unit_amount: chargeYen,
        product_data: {
          name: `TASUKI ${placementName(placement)} 掲載延長 ${extraDays}日間`,
          description: `${currentEndDate} の翌日から ${newEndDate} まで`,
        },
      },
      quantity: 1,
    }],
    locale: 'ja',
    invoice_creation: {
      enabled: true,
      invoice_data: {
        description: `TASUKI ${placementName(placement)} 掲載延長（${extraDays}日間）`,
        metadata: { memberId, adSlotId: slotId },
      },
    },
    payment_intent_data: { receipt_email: link.email || userEmail },
    success_url: `${origin}/?ad=extend-done`,
    cancel_url: `${origin}/?ad=extend-cancel&adId=${encodeURIComponent(slotId)}`,
    metadata: { memberId, adSlotId: slotId, adAction: 'extend', extraDays: String(extraDays), endDate: newEndDate },
  });

  await saveAdSlotSession(slotId, session.id);
  return NextResponse.json({ url: session.url });
}
