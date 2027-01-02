import type { FeatureBodyImage } from './feature-article';
import { apiFetch } from './api';

export type SocialPost = {
  id: string; authorId: string; authorName: string; company: string; industry: string; avatarUrl: string;
  title: string; body: string; imageUrl: string; visibility: 'members' | 'public'; status: 'draft' | 'published';
  createdAt: string; updatedAt: string; likeCount: number; commentCount: number; liked: boolean;
  latestComment?: Omit<SocialComment,'canDelete'> | null; following: boolean; reactions: {emoji: string; count: number; reacted: boolean}[]; canEdit: boolean; shareUrl: string;
};
export type SocialComment = { id: string; authorId: string; authorName: string; avatarUrl?: string; body: string; createdAt: string; canDelete: boolean };
export type SocialFeature = {id:string;title:string;subtitle:string;imageUrl:string;category:string;body:string;publishedAt:string;saved:boolean;bodyImages?:FeatureBodyImage[]};
export type FeaturedMember={id:string;name:string;company:string;summary:string;avatarUrl:string};
export type SocialScope = 'all' | 'following' | 'popular' | 'mine' | 'author';
type SaveInput = Pick<SocialPost, 'title' | 'body' | 'visibility' | 'status'> & { id?: string; imageUrl?: string };
type Action =
  | { action: 'like'; id: string; liked: boolean }
  | { action: 'react'; id: string; emoji: string; reacted: boolean }
  | { action: 'follow'; authorId: string; following: boolean }
  | { action: 'comment'; id: string; body: string }
  | { action: 'delete'; id: string }
  | { action: 'deleteComment'; commentId: string }
  | { action: 'report'; id: string; commentId?: string; reason: string; details?: string };

const path = '/api/social/posts';
const invalidResponse = () => new Error('サーバーの応答を読み込めませんでした。');
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: Record<string,unknown>, keys: string[]) => keys.every(key => typeof value[key] === 'string');
const commentShape = (value: unknown) => object(value) && strings(value,['id','authorId','authorName','body','createdAt']);
const postShape = (value: unknown) => object(value) && strings(value,['id','authorId','authorName','title','body','createdAt','shareUrl']) &&
  (value.visibility === 'members' || value.visibility === 'public') && (value.status === 'draft' || value.status === 'published') &&
  typeof value.canEdit === 'boolean' && typeof value.following === 'boolean' && typeof value.liked === 'boolean' &&
  Number.isFinite(value.likeCount) && Number.isFinite(value.commentCount) &&
  (value.latestComment == null || commentShape(value.latestComment)) &&
  Array.isArray(value.reactions) && value.reactions.every(r=>object(r) && typeof r.emoji === 'string' && Number.isFinite(r.count) && typeof r.reacted === 'boolean');
const featureShape = (value: unknown) => object(value) && strings(value,['id','title','body','imageUrl']) &&
  typeof value.saved === 'boolean' && (value.bodyImages == null || Array.isArray(value.bodyImages));
function checked<T>(value:T, valid:boolean):T {if(!valid)throw invalidResponse();return value;}
const postList = (value:unknown) => Array.isArray(value) && value.every(postShape);

export const socialApi = {
  list: ({ scope = 'all', authorId, q, cursor }: { scope?: SocialScope; authorId?: string; q?: string; cursor?: string } = {}, signal?: AbortSignal) => {
    const query = new URLSearchParams({ scope, limit: '20',stamps:'2' });
    if (authorId) query.set('authorId', authorId);
    if (q) query.set('q', q);
    if (cursor) query.set('cursor', cursor);
    return apiFetch<{ posts: SocialPost[]; nextCursor: string | null; following?: boolean }>(path + '?' + query, { signal }).then(r=>checked(r, postList(r.posts) && (r.nextCursor===null || typeof r.nextCursor==='string')));
  },
  detail: (id: string, signal?: AbortSignal) => apiFetch<{ post: SocialPost; comments: SocialComment[] }>(path + '?stamps=2&id=' + encodeURIComponent(id), { signal }).then(r=>checked(r, postShape(r.post) && Array.isArray(r.comments) && r.comments.every(c=>commentShape(c)&&typeof c.canDelete==='boolean'))),
  save: (input: SaveInput) => apiFetch<{ post: SocialPost }>(path, { method: 'POST', body: JSON.stringify({ action: 'save', ...input }) }).then(r=>checked(r,postShape(r.post))),
  act: (input: Action) => apiFetch<{ ok: true }>(path, { method: 'POST', body: JSON.stringify(input) }).then(r=>checked(r,r.ok===true)),
  image: (file: string) => {
    const body = new FormData();
    body.append('file', { uri: file, name: 'blog.jpg', type: 'image/jpeg' } as unknown as Blob);
    return apiFetch<{ url: string }>('/api/social/image', { method: 'POST', body }).then(r=>checked(r,typeof r.url==='string'&&r.url.startsWith('/api/social/image/')));
  },
  features: () => apiFetch<{ features: SocialFeature[] }>('/api/social/features').then(r=>checked(r,Array.isArray(r.features)&&r.features.every(featureShape))),
  saveFeature:(id:string,saved:boolean)=>apiFetch<{ok:boolean;saved:boolean}>('/api/social/features',{method:'POST',body:JSON.stringify({id,saved})}).then(r=>checked(r,r.ok===true&&typeof r.saved==='boolean')),
  feature: (id: string) => apiFetch<{ feature: SocialFeature; posts: SocialPost[];members:FeaturedMember[] }>('/api/social/features?stamps=2&id=' + encodeURIComponent(id)).then(r=>checked(r,featureShape(r.feature)&&postList(r.posts)&&Array.isArray(r.members)&&r.members.every(m=>object(m)&&strings(m,['id','name','company','summary','avatarUrl'])))),
};

export const canSharePost = (post: SocialPost) => post.visibility === 'public' && post.status === 'published' && /^https:\/\/tasuki\.club\/articles\/[\w-]+$/.test(post.shareUrl);

// The community timeline groups activity by calendar day in Japan, independent of device timezone.
export function socialDate(value: string) {
  const date = new Date(new Date(value).getTime() + 9 * 60 * 60 * 1000);
  if (!Number.isFinite(date.getTime())) return {key:'',heading:'',time:''};
  const pad = (n:number) => String(n).padStart(2,'0');
  const key = date.getUTCFullYear()+'/'+pad(date.getUTCMonth()+1)+'/'+pad(date.getUTCDate());
  return {key,heading:key+'('+['日','月','火','水','木','金','土'][date.getUTCDay()]+')',time:pad(date.getUTCHours())+':'+pad(date.getUTCMinutes())};
}
