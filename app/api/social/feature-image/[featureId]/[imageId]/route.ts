import {requireActiveMember} from '@/app/app-auth';
import {isAdminEmail} from '@/app/admin-emails';
import {featureImage} from '@/db/feature-images';
export async function GET(_request:Request,{params}:{params:Promise<{featureId:string;imageId:string}>}){
 const gate=await requireActiveMember();if(gate.response)return gate.response;
 const {featureId,imageId}=await params;
 const image=await featureImage(gate.user.userId,featureId,imageId,isAdminEmail(gate.user.email));
 if(!image||!['image/jpeg','image/png','image/webp'].includes(image.mime))return new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
 return new Response(image.file.body,{headers:{'Content-Type':image.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
