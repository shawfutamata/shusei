'use client';
import {Fragment,useCallback,useState} from 'react';
import {articleLine,articleParts,articleRequestId,bodyLines,imageAtLine,safeArticleUrl,type FeatureBodyImage} from './feature-article';
import styles from './SocialFeed.module.css';
// 表示できた公式画像は写真だけ。出典・alt・元データは残し、掲載停止や読込失敗時はリンクで案内する。
function ExternalFigure({image}:{image:FeatureBodyImage}){
 const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 const source=safeArticleUrl(image.sourceUrl);
 const ref=useCallback((node:HTMLImageElement|null)=>{if(node?.complete){if(node.naturalWidth)setLoaded(true);else setFailed(true);}},[]);
 return <figure className={styles.articleFigure}>{image.imageUrl&&!failed&&<img ref={ref} src={image.imageUrl} alt={image.caption||'特集記事の画像'} loading="lazy" onLoad={()=>setLoaded(true)} onError={()=>{setLoaded(false);setFailed(true)}}/>}{(!image.imageUrl||!loaded)&&source&&<figcaption><a href={source} target="_blank" rel="noopener noreferrer">出典を見る ↗</a></figcaption>}</figure>
}
export function FeatureBody({body,images=[]}:{body:string;images?:FeatureBodyImage[]}){
 const lines=bodyLines(body);
 function figures(line:number){return images.filter(i=>imageAtLine(i,line,lines.length)).map(i=>i.kind==='external'?<ExternalFigure key={i.id+'|'+i.imageUrl} image={i}/>:<figure className={styles.articleFigure} key={i.id}>{i.imageUrl&&<img src={i.imageUrl} alt={i.caption||'特集記事の画像'} loading="lazy"/>}{(i.caption||safeArticleUrl(i.sourceUrl)||i.requestId)&&<figcaption>{i.caption}{i.requestId&&<>　<a href={'/?request='+encodeURIComponent(i.requestId)}>元の案件を見る ›</a></>}{safeArticleUrl(i.sourceUrl)&&<>　<a href={safeArticleUrl(i.sourceUrl)} target="_blank" rel="noopener noreferrer">出典を見る ↗</a></>}</figcaption>}</figure>)}
 return <div className={styles.richArticle}>{figures(0)}{lines.map((raw,index)=>{const line=articleLine(raw);return <Fragment key={index}>{line.kind==='heading'?<h2>{line.text}</h2>:line.kind==='paragraph'?<p>{articleParts(line.text).map((part,n)=>part.url?<a key={n} href={part.url} target={articleRequestId(part.url)?undefined:"_blank"} rel="noopener noreferrer">{part.text}</a>:<Fragment key={n}>{part.text}</Fragment>)}</p>:<div className={styles.articleSpace}/>}{figures(index+1)}</Fragment>})}</div>
}
