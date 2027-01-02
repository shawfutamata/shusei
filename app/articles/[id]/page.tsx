import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { publicSocialPost, publicSocialImageInfo, imagePath } from '@/db/social';
import { serviceUrl } from '@/app/brand';

export const dynamic='force-dynamic';

// 本文とメタデータを同一リクエストで読む。画像も公開条件を確認してから取得する。
const getArticle = cache(async (id: string) => {
  const post = await publicSocialPost(id);
  if (!post) return null;
  const info = post.imageId ? await publicSocialImageInfo(post.imageId).catch(() => null) : null;
  const image = info ? { url:serviceUrl+imagePath(post.imageId), type:info.mime, width:info.width, height:info.height } : null;
  return { post, image };
});

export async function generateMetadata({params}:{params:Promise<{id:string}>}):Promise<Metadata>{
  const {id}=await params;const article=await getArticle(id);
  if(!article)return {robots:{index:false,follow:false}};
  const {post:p,image}=article;
  return {title:p.title+' | TASUKI',description:p.body.slice(0,150),openGraph:{type:'article',title:p.title,description:p.body.slice(0,150),url:serviceUrl+'/articles/'+id,images:image?[image]:[]},robots:{index:false,follow:true}};
}

export default async function Article({params}:{params:Promise<{id:string}>}){
  const {id}=await params;const article=await getArticle(id);if(!article)notFound();
  const {post:p,image}=article;
  return <>
    {/* 現行 vinext は Metadata の secureUrl を出力しないため、React のメタデータ要素で補う。 */}
    {image&&image.url.startsWith('https://')&&<meta property="og:image:secure_url" content={image.url}/>}
    <main style={{maxWidth:760,margin:'32px auto',padding:24,background:'white',color:'#182b3c',borderRadius:20}}><Link href="/" style={{color:'#e67543',fontWeight:800}}>TASUKI</Link><article><h1 style={{fontSize:'clamp(24px,5vw,40px)',lineHeight:1.4,margin:'30px 0 12px'}}>{p.title}</h1><p>{p.authorName}{p.company?' · '+p.company:''}</p><time>{p.createdAt.slice(0,10)}</time>{p.imageId&&<div style={{marginTop:24}}><img src={imagePath(p.imageId)} alt="" style={{width:'100%',height:'auto',borderRadius:12}}/></div>}<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.9,marginTop:24}}>{p.body}</p></article><Link href="/" style={{display:'block',marginTop:30,color:'#e67543'}}>TASUKIへ</Link></main>
  </>;
}
