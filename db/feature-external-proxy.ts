import {featureExternalSource} from '@/app/feature-external-sources';
import {socialImageHeader} from './social-image-info';
const limit=8*1024*1024;
/** 任意URLを受け取らない。固定された公式公開画像だけを、ユーザーのCookieやIPを転送せず取得。 */
export async function externalFeatureImage(key:unknown,fetchImage:typeof fetch=fetch){
 const source=featureExternalSource(key);if(!source)return null;
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),8000);
 try{
  const response=await fetchImage(source.imageUrl,{method:'GET',redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'image/webp,image/png,image/jpeg'},signal:controller.signal});
  const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||'';
  const size=Number(response.headers.get('content-length')||0);
  if(response.status!==200||!response.body||!['image/jpeg','image/png','image/webp'].includes(type)||!Number.isFinite(size)||size<0||size>limit){await response.body?.cancel();return null}
  reader=response.body.getReader();const chunks:Uint8Array[]=[];let received=0;
  while(true){const r=await reader.read();if(r.done)break;received+=r.value.length;if(received>limit){await reader.cancel();return null}chunks.push(r.value)}
  if(!received)return null;
  const data=new Uint8Array(received);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}
  const info=socialImageHeader(data);
  if(!info||info.mime!==type||!info.width||!info.height||info.width>8192||info.height>8192||info.width*info.height>32_000_000)return null;
  // コピーをR2/DBに保存しない。本人のブラウザを外部へ直接接続させない。
  return {file:{body:data.buffer},mime:type};
 }catch{return null}finally{clearTimeout(timeout);reader?.releaseLock()}
}
