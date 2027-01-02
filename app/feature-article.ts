export type FeatureBodyImage = {id:string;afterLine:number;imageUrl:string;caption:string;sourceUrl:string;kind:'upload'|'request'|'external';externalKey?:string;externalApproved?:boolean;externalStored?:boolean;externalReapproved?:boolean;uploadId?:string;requestId?:string;requestIndex?:number};
export type ArticlePart={text:string;url?:string};
export function safeArticleUrl(value:string):string {
  try { const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&url.hostname.includes('.')?url.href:''; }catch{return '';}
}
/** 自社の公開済み・会員限定案件リンクは、モバイルでも既存案件の詳細に遷移する。 */
export function articleRequestId(value:string){
  const safe=safeArticleUrl(value);if(!safe)return '';
  const url=new URL(safe),id=url.searchParams.get('request')||'';
  return url.hostname==='tasuki.club'&&url.pathname==='/'&&/^[A-Za-z0-9_-]{1,100}$/.test(id)?id:'';
}
const genericLabel=(url:string)=>articleRequestId(url)?'案件を見る':'公式サイトを見る';
/**
 * 既存の平文は保存したまま。『説明ラベル： https://…』と Markdown のラベルをリンクに変換。
 * 任意のHTMLは解釈せず、HTTPS以外・認証情報付きURLをリンクにしない。
 */
export function articleParts(value:string):ArticlePart[]{
  const parts:ArticlePart[]=[];let start=0;
  const token=/\[([^\]\n]{1,160})\]\((https:\/\/[^\s<>"'「」『』【】、。！？；（）]+?)\)|https:\/\/[^\s<>"'「」『』【】、。！？；（）]+/giu;
  for(const match of value.matchAll(token)){
    const raw=match[0],at=match.index;const markdown=!!match[1];
    const candidate=markdown?match[2]:raw.replace(/[),.;!?]+$/g,'');const url=safeArticleUrl(candidate);
    if(!url)continue;
    let prefix=value.slice(start,at),label=markdown?match[1]:'';
    if(!markdown){
      // 直前のラベルだけリンク化。通常の説明段落や句点以前はそのまま残す。
      const labelled=prefix.match(/(^|[\s、。！？；;|｜])([^：:\n。！？；;|｜]{1,100})[：:]\s*$/u);
      if(labelled&&labelled[2].trim()){
        label=labelled[2].trim();
        prefix=prefix.slice(0,labelled.index)+labelled[1]+(labelled[2].match(/^\s*/u)?.[0]??'');
      }
    }
    if(prefix)parts.push({text:prefix});
    parts.push({text:label||genericLabel(url),url});start=at+(markdown?raw.length:candidate.length);
  }
  if(start<value.length)parts.push({text:value.slice(start)});
  return parts;
}
export function articleLine(value:string):{kind:'heading'|'paragraph'|'space';text:string}{
  const line=value.trim();if(!line)return {kind:'space',text:''};
  const explicit=line.match(/^(?:#{1,4}\s+|[■◆●]\s*)(.+)$/);
  if(explicit)return {kind:'heading',text:explicit[1]};
  if(line.length<=90&&/^【[^】]+】$/.test(line))return {kind:'heading',text:line.slice(1,-1)};
  if(line.length<=75&&/^\d{1,2}\s*[.．、|｜]\s*\S/.test(line)&&!line.includes('https://'))return {kind:'heading',text:line};
  return {kind:'paragraph',text:line};
}
export function bodyLines(value:string){return value.replace(/\r\n?/g,'\n').split('\n');}
export function imageAtLine(image:FeatureBodyImage,line:number,count:number){return Math.max(0,Math.min(count,image.afterLine))===line;}
