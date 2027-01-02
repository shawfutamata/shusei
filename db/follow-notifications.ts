import { env } from 'cloudflare:workers';
// 遅延ロードにし、data のスキーマ初期化との循環依存を避ける。
const ensureDatabase=async()=>{await (await import('./data')).ensureDatabase();};

export type FollowNoticeKind = 'request' | 'blog';
const active = (alias: string) => `(${alias}.membership_status='active' OR (${alias}.membership_status='past_due' AND julianday(${alias}.membership_period_end)>julianday('now')))`;
const unblocked = (viewer: string, author: string) => `NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_id=${viewer} AND b.blocked_id=${author}) OR (b.blocker_id=${author} AND b.blocked_id=${viewer}))`;
const pref = (kind: FollowNoticeKind) => kind==='request'?'follow_notify_requests':'follow_notify_blogs';
const stillVisible = `EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=n.member_id AND f.author_id=n.author_id)
 AND ${active('a')} AND ${unblocked('n.member_id','n.author_id')}
 AND ((n.kind='request' AND r.id IS NOT NULL AND r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours'))) OR (n.kind='blog' AND p.id IS NOT NULL AND p.status='published'))`;
const joins = `FROM follow_notices n JOIN members a ON a.id=n.author_id
 LEFT JOIN requests r ON n.kind='request' AND r.id=n.subject_id AND r.author_id=n.author_id
 LEFT JOIN social_posts p ON n.kind='blog' AND p.id=n.subject_id AND p.author_id=n.author_id`;

/** 公開時だけ通知を作る。本文や写真は複製せず、閲覧のたびに公開状態とブロックを再確認する。 */
export async function recordFollowPublication(kind: FollowNoticeKind, subjectId: string, authorId: string) {
  const claim = crypto.randomUUID(), now = new Date().toISOString();
  const source = kind==='blog'
    ? "EXISTS(SELECT 1 FROM social_posts p WHERE p.id=?1 AND p.author_id=?2 AND p.status='published' AND p.follow_notice_claim=?4)"
    : "EXISTS(SELECT 1 FROM requests r WHERE r.id=?1 AND r.author_id=?2 AND r.status='open' AND (r.deadline='' OR r.deadline>=date('now','+9 hours')))";
  const insert = env.DB.prepare(`INSERT OR IGNORE INTO follow_notices (member_id,author_id,kind,subject_id,created_at)
    SELECT f.follower_id,?2,'${kind}',?1,?3 FROM social_follows f JOIN members m ON m.id=f.follower_id JOIN members a ON a.id=f.author_id
    WHERE f.author_id=?2 AND f.follower_id<>?2 AND m.${pref(kind)}=1 AND ${active('m')} AND ${active('a')} AND ${unblocked('f.follower_id','f.author_id')} AND ${source}`)
    .bind(...(kind==='blog'?[subjectId,authorId,now,claim]:[subjectId,authorId,now]));
  if(kind==='blog'){
    const results=await env.DB.batch([env.DB.prepare("UPDATE social_posts SET follow_notice_claim=? WHERE id=? AND author_id=? AND status='published' AND follow_notice_claim=''").bind(claim,subjectId,authorId),insert]);
    return Boolean(results[0].meta.changes);
  }
  await insert.run();
  return true;
}

export async function getFollowNotices(memberId: string, summary=false) {
  await ensureDatabase();
  const setting=await env.DB.prepare('SELECT follow_notify_requests AS requests,follow_notify_blogs AS blogs FROM members WHERE id=?').bind(memberId).first<{requests:number;blogs:number}>();
  const [items,count]=await Promise.all([
    summary?Promise.resolve({results:[]}):env.DB.prepare(`SELECT n.kind,n.subject_id AS subjectId,n.author_id AS authorId,a.display_name AS authorName,COALESCE(r.title,p.title) AS title,n.created_at AS createdAt,n.read_at AS readAt ${joins} WHERE n.member_id=? AND ${stillVisible} ORDER BY n.created_at DESC,n.subject_id DESC LIMIT 100`).bind(memberId).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n ${joins} WHERE n.member_id=? AND n.read_at='' AND ${stillVisible}`).bind(memberId).first<{n:number}>()
  ]);
  return {requests:!!setting?.requests,blogs:!!setting?.blogs,notices:items.results,unread:count?.n??0};
}
export async function setFollowNoticePreferences(memberId:string, requests:boolean, blogs:boolean){
  await ensureDatabase();
  await env.DB.prepare('UPDATE members SET follow_notify_requests=?,follow_notify_blogs=? WHERE id=?').bind(requests?1:0,blogs?1:0,memberId).run();
}
export async function readFollowNotice(memberId:string, kind:FollowNoticeKind|null, subjectId:string){
  await ensureDatabase();
  const now=new Date().toISOString();
  if(kind) await env.DB.prepare("UPDATE follow_notices SET read_at=? WHERE member_id=? AND kind=? AND subject_id=? AND read_at=''").bind(now,memberId,kind,subjectId).run();
  else await env.DB.prepare("UPDATE follow_notices SET read_at=? WHERE member_id=? AND read_at=''").bind(now,memberId).run();
}
