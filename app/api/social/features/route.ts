import { socialStampVersion } from '@/app/social-stamps';
import { requireActiveMember } from '@/app/app-auth';
import { allowsCredentialedWrite } from '@/app/credentialed-write';
import { socialFeatures,saveSocialFeature } from '@/db/social';
import { socialJson,socialFailure } from '../response';
export async function GET(request:Request){const gate=await requireActiveMember();if(gate.response)return gate.response;try{return socialJson(await socialFeatures(gate.user.userId,new URL(request.url).searchParams.get('id'),socialStampVersion(new URL(request.url).searchParams.get('stamps'))));}catch(e){return socialFailure(e);}}

export async function POST(request:Request){if(!allowsCredentialedWrite(request))return socialJson({error:'送信元を確認してください。'},403);const gate=await requireActiveMember();if(gate.response)return gate.response;try{const input=await request.json() as {id?:unknown;saved?:unknown};if(typeof input?.id!=='string'||typeof input.saved!=='boolean')return socialJson({error:'入力内容を確認してください。'},400);return socialJson(await saveSocialFeature(gate.user.userId,input.id,input.saved));}catch(e){return socialFailure(e);}}
