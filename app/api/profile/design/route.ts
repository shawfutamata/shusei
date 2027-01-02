import { requireActiveMember } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { getProfileDesign,saveProfileDesign,ProfileDesignError } from '@/db/profile-design';
import { socialJson } from '../../social/response';
export async function GET(){const gate=await requireActiveMember();if(gate.response)return gate.response;return socialJson(await getProfileDesign(gate.user.userId));}
export async function POST(request:Request){if(!allowsCredentialedWrite(request))return socialJson({error:'送信元を確認してください。'},403);const gate=await requireActiveMember();if(gate.response)return gate.response;try{if(!request.headers.get('content-type')?.includes('multipart/form-data')||Number(request.headers.get('content-length')||0)>5*1024*1024)return socialJson({error:'画像のサイズをご確認ください。'},400);return socialJson(await saveProfileDesign(gate.user.userId,await request.formData()));}catch(e){return socialJson({error:e instanceof ProfileDesignError?e.message:'デザインを保存できませんでした。'},e instanceof ProfileDesignError?e.code:500);}}
