export type FeatureBodyImage = {id:string;afterLine:number;imageUrl:string;caption:string;sourceUrl:string;kind:'upload'|'request';uploadId?:string;requestId?:string;requestIndex?:number};
export type ArticlePart={text:string;url?:string};
export function safeArticleUrl(value:string):string {
  try { const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&url.hostname.includes('.')?url.href:''; }catch{return '';}
}
export function articleParts(value:string):ArticlePart[]{
  const parts:ArticlePart[]=[];let start=0;
  for(const match of value.matchAll(/https:\/\/[^\s<>"'「」『』【】、。！？；（）]+/giu)){
    const raw=match[0],at=match.index;const candidate=raw.replace(/[),.;!?]+$/g,'');const url=safeArticleUrl(candidate);
    if(!url)continue;
    if(at>start)parts.push({text:value.slice(start,at)});
    parts.push({text:candidate,url});start=at+candidate.length;
  }
  if(start<value.length)parts.push({text:value.slice(start)});
  return parts;
}
export function articleLine(value:string):{kind:'heading'|'paragraph'|'space';text:string}{
  const line=value.trim();if(!line)return {kind:'space',text:''};
  const explicit=line.match(/^(?:#{1,4}\s+|[■◆●]\s*)(.+)$/);
  if(explicit)return {kind:'heading',text:explicit[1]};
  if(line.length<=90&&/^【[^】]+】$/.test(line))return {kind:'heading',text:line.slice(1,-1)};
  if(line.length<=75&&/^\d{1,2}[.．、]\s*\S/.test(line)&&!line.includes('https://'))return {kind:'heading',text:line};
  return {kind:'paragraph',text:line};
}
export function bodyLines(value:string){return value.replace(/\r\n?/g,'\n').split('\n');}
export function imageAtLine(image:FeatureBodyImage,line:number,count:number){return Math.max(0,Math.min(count,image.afterLine))===line;}
