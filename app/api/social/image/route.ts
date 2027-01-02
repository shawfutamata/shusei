import { requireActiveMember } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { uploadSocialImage } from '@/db/social';
import { socialJson,socialFailure } from '../response';
export async function POST(request:Request){if(!allowsCredentialedWrite(request))return socialJson({error:'送信元を確認してください。'},403);const gate=await requireActiveMember();if(gate.response)return gate.response;try{if(Number(request.headers.get('content-length')||0)>7*1024*1024)return socialJson({error:'画像は6MB以下にしてください。'},413);const file=(await request.formData()).get('file');if(!(file instanceof File))return socialJson({error:'画像を選択してください。'},400);return socialJson(await uploadSocialImage(gate.user.userId,file),201);}catch(e){return socialFailure(e);}}
