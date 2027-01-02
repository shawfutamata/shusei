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
export const socialApi = {
  list: ({ scope = 'all', authorId, q, cursor }: { scope?: SocialScope; authorId?: string; q?: string; cursor?: string } = {}, signal?: AbortSignal) => {
    const query = new URLSearchParams({ scope, limit: '20',stamps:'2' });
    if (authorId) query.set('authorId', authorId);
    if (q) query.set('q', q);
    if (cursor) query.set('cursor', cursor);
    return apiFetch<{ posts: SocialPost[]; nextCursor: string | null; following?: boolean }>(path + '?' + query, { signal });
  },
  detail: (id: string, signal?: AbortSignal) => apiFetch<{ post: SocialPost; comments: SocialComment[] }>(path + '?stamps=2&id=' + encodeURIComponent(id), { signal }),
  save: (input: SaveInput) => apiFetch<{ post: SocialPost }>(path, { method: 'POST', body: JSON.stringify({ action: 'save', ...input }) }),
  act: (input: Action) => apiFetch<{ ok: true }>(path, { method: 'POST', body: JSON.stringify(input) }),
  image: (file: string) => {
    const body = new FormData();
    body.append('file', { uri: file, name: 'blog.jpg', type: 'image/jpeg' } as unknown as Blob);
    return apiFetch<{ url: string }>('/api/social/image', { method: 'POST', body });
  },
  features: () => apiFetch<{ features: SocialFeature[] }>('/api/social/features'),
  saveFeature:(id:string,saved:boolean)=>apiFetch<{ok:boolean;saved:boolean}>('/api/social/features',{method:'POST',body:JSON.stringify({id,saved})}),
  feature: (id: string) => apiFetch<{ feature: SocialFeature; posts: SocialPost[];members:FeaturedMember[] }>('/api/social/features?stamps=2&id=' + encodeURIComponent(id)),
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
