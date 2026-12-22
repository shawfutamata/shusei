import { NextResponse } from 'next/server';
import { lineSignupReady } from '@/app/line-auth';
import { beginLineAuthorization } from '@/app/line-oauth-start';
import { consumeLineSignupHandoff, lineSignupTicketFromUrl, verifiedLineSignup } from '@/db/line-signup';

export const dynamic = 'force-dynamic';

/** LIFFのEndpoint。外部SDKは読まず、チケット消費後に既存のLINE認可へ合流する。 */
export async function GET(request: Request) {
  const fail = (code: string) => {
    const response = NextResponse.redirect(new URL(`/register?login=${encodeURIComponent(code)}`, request.url), 303);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  };
  if (!lineSignupReady()) return fail('line_unconfigured');
  const ticket = lineSignupTicketFromUrl(new URL(request.url));
  const draftId = ticket ? await consumeLineSignupHandoff(ticket) : null;
  if (!draftId || !await verifiedLineSignup(draftId)) return fail('line_liff');
  return beginLineAuthorization(request, 'signup', '', '', '/', draftId);
}
