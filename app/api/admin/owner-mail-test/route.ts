import { env } from 'cloudflare:workers';
import { NextResponse } from 'next/server';
import { body, getAuthorizedTestOwner, ready, subject, testKey } from '@/app/owner-mail-test';

const origin = 'https://tasuki.club';
const cache = { 'cache-control': 'private, no-store' };
function redirectToStatus() {
  return NextResponse.redirect(new URL('/admin/owner-mail-test', origin), { status:303, headers:cache });
}
export async function POST(request: Request) {
  const owner = await getAuthorizedTestOwner();
  if (!owner) return new NextResponse(null,{status:404,headers:cache});
  if (new URL(request.url).origin !== origin || request.headers.get('origin') !== origin) {
    return new NextResponse(null,{status:403,headers:cache});
  }
  const contentType=request.headers.get('content-type')||'';
  if (!contentType.startsWith('application/x-www-form-urlencoded') || !ready()) {
    return new NextResponse(null,{status:503,headers:cache});
  }
  if ((await request.formData()).get('confirm') !== 'owner-test-v1') {
    return new NextResponse(null,{status:400,headers:cache});
  }
  // A single purpose-specific table, when the designated owner actually requests this test.
  // Never run at application startup or on GET; no member data is mutated or stored here.
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_owner_mail_test (id TEXT PRIMARY KEY, state TEXT NOT NULL CHECK(state IN ('attempting','accepted','rejected','unknown')))").run();
    const claim=await env.DB.prepare("INSERT OR IGNORE INTO admin_owner_mail_test(id,state) VALUES (?,'attempting')").bind(testKey).run();
    if (!claim.success || claim.meta?.changes !== 1) return redirectToStatus();
  } catch {
    return new NextResponse('テストの予約記録を確認できないため、送信していません。',{status:503,headers:cache});
  }
  let state='unknown';
  try {
    const response=await fetch('https://api.resend.com/emails', {
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(8000),
      headers:{authorization:`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json','Idempotency-Key':testKey},
      body:JSON.stringify({from:env.AUTH_FROM_EMAIL,to:[owner], subject, text:body}),
    });
    if(response.ok){
      const data=await response.json() as {id?:string};
      if(data.id) state='accepted';
    } else if(response.status>=400 && response.status<500 && ![408,409,425,429].includes(response.status)){
      state='rejected';
    }
  } catch { /* unknown: do not retry */ }
  await env.DB.prepare("UPDATE admin_owner_mail_test SET state=? WHERE id=? AND state='attempting'").bind(state,testKey).run().catch(()=>{});
  return redirectToStatus();
}
