import { splitHttpUrls, splitAdDescriptionLinks } from './http-url-text';

export default function LinkifiedText({ text }: { text: string }) {
  return splitHttpUrls(text).map((part, index) => part.kind === 'url'
    ? <a key={`${part.value}-${index}`} className="need-body-link" href={part.value} target="_blank" rel="noopener noreferrer">{part.value}</a>
    : <span key={`text-${index}`}>{part.value}</span>);
}

export function AdLinkifiedText({ text }: { text: string }) {
  return splitAdDescriptionLinks(text).map((part, index) => part.kind === 'url'
    ? <a key={`ad-link-${index}`} className="need-body-link" href={part.value} target="_blank" rel="noopener noreferrer">{part.label}</a>
    : <span key={`ad-text-${index}`}>{part.value}</span>);
}
