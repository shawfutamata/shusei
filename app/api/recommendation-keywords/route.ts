import { NextResponse } from 'next/server';
import { requireActiveMember } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { parseRecommendationKeywords } from '@/app/recommendation-keywords';
import { getMemberRecommendationKeywords, setMemberRecommendationKeywords } from '@/db/data';

const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Authorization' };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers });

export async function GET() {
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  return reply({ keywords: await getMemberRecommendationKeywords(gate.user.userId) });
}

async function boundedJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, data = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(data + decoder.decode());
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return null; }
      data += decoder.decode(value, { stream: true });
    }
  } catch { return null; }
}

export async function PUT(request: Request) {
  // This settings editor is same-origin only, and never takes a target account ID.
  if (!allowsCredentialedWrite(request)) return reply({ error: 'forbidden' }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return reply({ error: 'invalid_keywords' }, 400);
  const gate = await requireActiveMember();
  if (gate.response) return gate.response;
  const keywords = parseRecommendationKeywords(await boundedJson(request));
  if (!keywords) return reply({ error: 'invalid_keywords' }, 400);
  const saved = await setMemberRecommendationKeywords(gate.user.userId, keywords);
  return saved ? reply({ keywords }) : reply({ error: 'inactive_member' }, 403);
}
