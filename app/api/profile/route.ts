import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { recordProductEvent } from '@/db/product-events';
import { notifyIndustryCap, updateMemberProfile } from '@/db/data';
import { COMPANY_PR_MAX, prefectures, type Prefecture } from '@/app/profile-options';
import { parseIndustryEntries } from '@/app/industry-keywords';
import { cleanFacebookUrl } from '@/app/social-links';

const allowedBands = ['', 'revenue_10_30', 'revenue_30_70', 'revenue_70_100', 'revenue_100_plus'];
/**
 * ふりがなに入れてよい文字。ひらがな・カタカナ・長音・中黒・空白だけ。
 * 漢字のまま入れてしまう間違いを、ここで止める。任意なので空は通す。
 */
const kanaOnly = /^[ぁ-んァ-ヶー・\u3000\s]*$/;

export async function PATCH(request: Request) {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const user = gate.user;
  const body = await request.formData();
  const displayName = clean(body.get('displayName'), 40);
  const nameKana = clean(body.get('nameKana'), 60);
  const company = clean(body.get('company'), 80);
  const companyKana = clean(body.get('companyKana'), 100);
  // 会場は画面から外してある。欄が無いときは undefined のまま渡し、保存済みの値を残す。
  // 古いアプリが会場を送ってきたときだけ、その値を受け取る。
  const venue = body.has('venue') ? clean(body.get('venue'), 60) : undefined;
  const positionTitle = clean(body.get('positionTitle'), 60);
  const businessArea = clean(body.get('businessArea'), 60);
  const rawIndustries = body.get('industries');
  const legacyIndustry = clean(body.get('primaryIndustry'), 40);
  const industries = rawIndustries === null ? (legacyIndustry ? [legacyIndustry] : []) : (typeof rawIndustries === 'string' ? parseIndustryEntries(rawIndustries, 6) : null);
  // 選べる数はランクで増える（app/rank-perks.ts）。画面の見た目ではなく、ここで止める。
  const rawNotify = body.get('notifyIndustries');
  const notifyIndustries = rawNotify === null ? [] : typeof rawNotify === 'string' ? parseIndustryEntries(rawNotify, await notifyIndustryCap(user.userId)) : null;
  const annualRevenueBand = clean(body.get('annualRevenueBand'), 30);
  // 入力そのままではなく、Facebookのプロフィールとして通る形だけを保存する。
  // 自社のPR。**長さだけ止めて、中身には手を入れない。** 会社のことは
  // 本人がいちばん分かっている。改行はそのまま残す（段落で書く人がいる）。
  const companyPr = clean(body.get('companyPr'), COMPANY_PR_MAX);
  const rawFacebook = clean(body.get('facebookUrl'), 200);
  const facebookUrl = cleanFacebookUrl(rawFacebook);
  if (rawFacebook && !facebookUrl) {
    return NextResponse.json({ error: 'FacebookのURLを確認してください。例：https://www.facebook.com/your.name' }, { status: 400 });
  }
  const avatar = body.get('avatar');
  if (!displayName) {
    return NextResponse.json({ error: 'お名前を入力してください。' }, { status: 400 });
  }
  // 会場は画面から外してあるので、必須にしない。列は残してある。
  // 屋号を持たない方もいるので、法人名だけを求める書き方にしない。
  if (!company) {
    return NextResponse.json({ error: '会社名・屋号を入力してください。屋号をお持ちでない方は「フリーランス」で構いません。' }, { status: 400 });
  }
  if (!kanaOnly.test(nameKana)) {
    return NextResponse.json({ error: 'お名前のふりがなは、ひらがな・カタカナで入力してください。' }, { status: 400 });
  }
  if (!kanaOnly.test(companyKana)) {
    return NextResponse.json({ error: '会社名のふりがなは、ひらがな・カタカナで入力してください。' }, { status: 400 });
  }
  if (!allowedBands.includes(annualRevenueBand)) {
    return NextResponse.json({ error: '年商の選択内容を確認してください。' }, { status: 400 });
  }
  if (businessArea && !prefectures.includes(businessArea as Prefecture)) {
    return NextResponse.json({ error: '活動エリアは47都道府県から選択してください。' }, { status: 400 });
  }
  if (!industries || industries.length > 6 || industries.some((industry) => industry.length > 40)) {
    return NextResponse.json({ error: '業種の選択内容を確認してください。' }, { status: 400 });
  }
  if (!notifyIndustries) {
    return NextResponse.json({ error: 'おすすめ業種の文字数や登録数をご確認ください。' }, { status: 400 });
  }
  let avatarUpload: { bytes: ArrayBuffer; contentType: string } | undefined;
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > 5 * 1024 * 1024) return NextResponse.json({ error: '顔写真は5MB以下にしてください。' }, { status: 400 });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(avatar.type)) return NextResponse.json({ error: '顔写真はJPEG・PNG・WebPに対応しています。' }, { status: 400 });
    const bytes = await avatar.arrayBuffer();
    if (!isSupportedImage(bytes, avatar.type)) return NextResponse.json({ error: '画像ファイルを確認してください。' }, { status: 400 });
    avatarUpload = { bytes, contentType: avatar.type };
  }
  try {
    const avatarUrl = await updateMemberProfile(user, { displayName, nameKana, company, companyKana, venue, positionTitle, businessArea, industries, notifyIndustries, annualRevenueBand, facebookUrl, companyPr, avatar: avatarUpload });
    await recordProductEvent(user.userId, 'profile_updated').catch(() => console.error('Profile update event could not be recorded'));
    return NextResponse.json({ displayName, nameKana, company, companyKana, venue: venue ?? '', positionTitle, businessArea, primaryIndustry: industries[0] ?? '', industries, notifyIndustries, annualRevenueBand, facebookUrl, companyPr, avatarUrl });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'プロフィールを保存できませんでした。' }, { status: 400 });
  }
}

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function isSupportedImage(buffer: ArrayBuffer, contentType: string) {
  const bytes = new Uint8Array(buffer);
  if (contentType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
}
