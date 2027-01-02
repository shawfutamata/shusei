import { apiFetch } from './api';
export type FollowNotice = {kind:'request'|'blog';subjectId:string;authorId:string;authorName:string;title:string;createdAt:string;readAt:string};
export type FollowInbox = {requests:boolean;blogs:boolean;notices:FollowNotice[];unread:number};
const path='/api/social/notifications';
function validate(value:FollowInbox) {
  if(typeof value.requests!=='boolean'||typeof value.blogs!=='boolean'||!Number.isFinite(value.unread)||!Array.isArray(value.notices)||
    value.notices.some(n=>!n||(n.kind!=='blog'&&n.kind!=='request')||typeof n.subjectId!=='string'||typeof n.title!=='string'))
    throw new Error('通知の応答を読み込めませんでした。');
  return value;
}
export const followNoticeApi={
  load:(summary=false)=>apiFetch<FollowInbox>(path+(summary?'?summary=1':'')).then(validate),
  change:(input:{action:'preferences';requests:boolean;blogs:boolean}|{action:'read';kind:'request'|'blog';subjectId:string}|{action:'readAll'})=>apiFetch<FollowInbox>(path,{method:'POST',body:JSON.stringify(input)}).then(validate),
};
