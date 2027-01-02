import { apiFetch } from './api';
export type FollowNotice = {kind:'request'|'blog';subjectId:string;authorId:string;authorName:string;title:string;createdAt:string;readAt:string};
export type FollowInbox = {requests:boolean;blogs:boolean;notices:FollowNotice[];unread:number};
const path='/api/social/notifications';
export const followNoticeApi={
  load:(summary=false)=>apiFetch<FollowInbox>(path+(summary?'?summary=1':'')),
  change:(input:{action:'preferences';requests:boolean;blogs:boolean}|{action:'read';kind:'request'|'blog';subjectId:string}|{action:'readAll'})=>apiFetch<FollowInbox>(path,{method:'POST',body:JSON.stringify(input)}),
};
