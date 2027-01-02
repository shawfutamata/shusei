import { socialStampVersion } from '@/app/social-stamps';
import { requireActiveMember } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { listSocial,socialDetail,socialAction } from '@/db/social';
import { socialJson,socialFailure } from '../response';
export async function GET(request:Request){const gate=await requireActiveMember();if(gate.response)return gate.response;const q=new URL(request.url).searchParams;try{return socialJson(q.has('id')?await socialDetail(gate.user.userId,q.get('id')!,socialStampVersion(q.get('stamps'))):await listSocial(gate.user.userId,q));}catch(e){return socialFailure(e);}}
export async function POST(request:Request){if(!allowsCredentialedWrite(request))return socialJson({error:'送信元を確認してください。'},403);const gate=await requireActiveMember();if(gate.response)return gate.response;try{const body=await request.json();if(!body||typeof body!=='object'||Array.isArray(body))return socialJson({error:'入力内容を確認してください。'},400);return socialJson(await socialAction(gate.user.userId,body as Record<string,unknown>));}catch(e){return socialFailure(e);}}
