import {getAdmin} from '@/app/admin-auth';
import {externalFeatureImage} from '@/db/feature-external-proxy';
export async function GET(_request:Request,{params}:{params:Promise<{key:string}>}){
 if(!await getAdmin())return new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
 const image=await externalFeatureImage((await params).key);
 if(!image)return new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
 return new Response(image.file.body,{headers:{'Content-Type':image.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
