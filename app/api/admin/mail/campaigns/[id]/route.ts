import { NextResponse } from 'next/server';
import { getAdmin } from '@/app/admin-auth';
import { campaignRecipients } from '@/db/mail-campaigns';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!await getAdmin()) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  const { id } = await context.params;
  const detail = await campaignRecipients(id);
  if (!detail) return NextResponse.json({ error: '見つかりません。' }, { status: 404 });
  return NextResponse.json(detail);
}
