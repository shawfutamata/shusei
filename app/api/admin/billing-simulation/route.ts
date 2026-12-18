import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { getReadOnlyAdmin } from '@/app/admin-records-auth';
import { runSimulation, safeSimulationError, simulationDashboard } from './state';

function response(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

// 本番ビルドでは無効。接続済み実データとは分け、localhostの明示的な演習だけを許す。
function enabled(request: Request): boolean {
  if (!import.meta.env.DEV || env.STRIPE_ADMIN_SIMULATION !== 'on') return false;
  const url = new URL(request.url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return false;
  return !request.headers.has('origin') || request.headers.get('origin') === url.origin;
}
const hidden = () => response({ error: '演習は利用できません。' }, 404);

export async function GET(request: Request) {
  if (!enabled(request)) return hidden();
  const admin = await getReadOnlyAdmin();
  if (!admin) return hidden();
  try {
    return response(simulationDashboard(admin.userId));
  } catch (error) {
    const { message, status } = safeSimulationError(error);
    return response({ error: message }, status);
  }
}

export async function POST(request: Request) {
  if (!enabled(request)) return hidden();
  const admin = await getReadOnlyAdmin();
  if (!admin) return hidden();
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return response({ error: '入力形式を確認してください。' }, 415);
  const size = Number(request.headers.get('content-length') ?? 0);
  if (size > 2048) return response({ error: '演習の入力が大きすぎます。' }, 413);
  try {
    const raw = await request.text();
    if (raw.length > 2048) return response({ error: '演習の入力が大きすぎます。' }, 413);
    const body: unknown = JSON.parse(raw);
    return response(runSimulation(admin.userId, body));
  } catch (error) {
    if (error instanceof SyntaxError) return response({ error: '入力形式を確認してください。' }, 400);
    const { message, status } = safeSimulationError(error);
    return response({ error: message }, status);
  }
}
