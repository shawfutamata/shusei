import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { publicSocialPost,imagePath } from '@/db/social';
import { serviceUrl } from '@/app/brand';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{id:string}>}):Promise<Metadata>{const {id}=await params;const p=await publicSocialPost(id);if(!p)return {robots:{index:false,follow:false}};return {title:p.title+' | TASUKI',description:p.body.slice(0,150),openGraph:{title:p.title,description:p.body.slice(0,150),url:serviceUrl+'/articles/'+id,images:p.imageId?[serviceUrl+imagePath(p.imageId)]:[]},robots:{index:false,follow:true}};}
export default async function Article({params}:{params:Promise<{id:string}>}){const {id}=await params;const p=await publicSocialPost(id);if(!p)notFound();return <main style={{maxWidth:760,margin:'32px auto',padding:24,background:'white',color:'#182b3c',borderRadius:20}}><Link href="/" style={{color:'#e67543',fontWeight:800}}>TASUKI</Link><article><h1 style={{fontSize:'clamp(24px,5vw,40px)',lineHeight:1.4,margin:'30px 0 12px'}}>{p.title}</h1><p>{p.authorName}{p.company?' · '+p.company:''}</p><time>{p.createdAt.slice(0,10)}</time>{p.imageId&&<div style={{marginTop:24}}><img src={imagePath(p.imageId)} alt="" style={{width:'100%',height:'auto',borderRadius:12}}/></div>}<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.9,marginTop:24}}>{p.body}</p></article><Link href="/" style={{display:'block',marginTop:30,color:'#e67543'}}>TASUKIへ</Link></main>}
