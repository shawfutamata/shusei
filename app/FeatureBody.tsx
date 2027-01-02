'use client';
import {Fragment} from 'react';
import {articleLine,articleParts,articleRequestId,bodyLines,imageAtLine,safeArticleUrl,type FeatureBodyImage} from './feature-article';
import styles from './SocialFeed.module.css';
export function FeatureBody({body,images=[]}:{body:string;images?:FeatureBodyImage[]}){
 const lines=bodyLines(body);
 function figures(line:number){return images.filter(i=>imageAtLine(i,line,lines.length)).map(i=><figure className={styles.articleFigure} key={i.id}>{i.imageUrl&&<img src={i.imageUrl} alt={i.caption||'特集記事の画像'} loading="lazy" onError={i.kind==='external'?e=>{e.currentTarget.style.display='none'}:undefined}/>}{(i.caption||safeArticleUrl(i.sourceUrl)||i.requestId)&&<figcaption>{i.caption}{i.requestId&&<>　<a href={'/?request='+encodeURIComponent(i.requestId)}>元の案件を見る ›</a></>}{safeArticleUrl(i.sourceUrl)&&<>　<a href={safeArticleUrl(i.sourceUrl)} target="_blank" rel="noopener noreferrer">出典を見る ↗</a></>}</figcaption>}</figure>)}
 return <div className={styles.richArticle}>{figures(0)}{lines.map((raw,index)=>{const line=articleLine(raw);return <Fragment key={index}>{line.kind==='heading'?<h2>{line.text}</h2>:line.kind==='paragraph'?<p>{articleParts(line.text).map((part,n)=>part.url?<a key={n} href={part.url} target={articleRequestId(part.url)?undefined:"_blank"} rel="noopener noreferrer">{part.text}</a>:<Fragment key={n}>{part.text}</Fragment>)}</p>:<div className={styles.articleSpace}/>}{figures(index+1)}</Fragment>})}</div>
}
