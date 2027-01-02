import { getAppAccess } from '@/app/app-auth';
import { socialImage } from '@/db/social';
import { socialJson,socialFailure } from '../../response';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){try{const access=await getAppAccess({readOnly:true}),{id}=await params;const image=await socialImage(access?.membership.canUseApp?access.user.userId:null,id);if(!image)return socialJson({error:'画像が見つかりません。'},404);return new Response(image.file.body,{headers:{'Content-Type':image.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}catch(e){return socialFailure(e);}}
