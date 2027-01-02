// この入口は隔離D1の試験専用。本番ルートには含めない。
import { ensureDatabase } from '../db/data';
import { dumpDatabase } from '../db/backup';
import { consumeLineSignupHandoff, issueLineSignupHandoff, lineSignupTicketFromUrl, startLineSignup, verifiedLineSignup } from '../db/line-signup';
import { POST } from '../app/api/auth/line/registration/route';
import { GET as configGet } from '../app/api/auth/line/config/route';
const worker = { async fetch(request: Request) {
  const path = new URL(request.url).pathname;
  if (path === '/api/auth/line/registration') return POST(request);
  if (path === '/api/auth/line/config') return configGet();
  try {
    const body = await request.json() as Record<string, unknown>;
    await ensureDatabase();
    switch (body.action) {
      case 'start': return Response.json(await startLineSignup({ name: body.name, email: body.email, invite: body.invite, consent: body.consent, featureMaterialConsentVersion:body.featureMaterialConsentVersion, lineConsent: body.lineConsent, mailConsent: body.mailConsent, draftId: body.draftId }, typeof body.browserToken === 'string' ? body.browserToken : undefined));
      case 'verified': return Response.json(await verifiedLineSignup(String(body.draftId || ''), typeof body.browserToken === 'string' ? body.browserToken : undefined));
      case 'issue': return Response.json({ ticket: await issueLineSignupHandoff(String(body.draftId || '')) });
      case 'consume': return Response.json({ draftId: await consumeLineSignupHandoff(String(body.ticket || '')) });
      case 'ticketFromUrl': return Response.json({ ticket: lineSignupTicketFromUrl(new URL(String(body.url || 'https://tasuki.club/register/liff'))) });
      case 'backup': return Response.json(await dumpDatabase());
    }
    return Response.json({ ok: true });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Failed' }, { status: 400 }); }
} };

export default worker;
