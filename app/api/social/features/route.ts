import { requireActiveMember } from '@/app/app-auth';
import { socialFeatures } from '@/db/social';
import { socialJson,socialFailure } from '../response';
export async function GET(request:Request){const gate=await requireActiveMember();if(gate.response)return gate.response;try{return socialJson(await socialFeatures(gate.user.userId,new URL(request.url).searchParams.get('id')));}catch(e){return socialFailure(e);}}
