import { getAdmin } from '@/app/admin-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { adminSocial,adminSocialAction } from '@/db/social';
import { socialJson,socialFailure } from '../response';
export async function GET(){const admin=await getAdmin();if(!admin)return socialJson({error:'見つかりません。'},404);try{return socialJson(await adminSocial());}catch(e){return socialFailure(e);}}
export async function POST(request:Request){const admin=await getAdmin();if(!admin)return socialJson({error:'見つかりません。'},404);if(!allowsCredentialedWrite(request))return socialJson({error:'送信元を確認してください。'},403);try{const body=await request.json();if(!body||typeof body!=='object'||Array.isArray(body))return socialJson({error:'入力内容を確認してください。'},400);return socialJson(await adminSocialAction(admin.userId,body as Record<string,unknown>));}catch(e){return socialFailure(e);}}
