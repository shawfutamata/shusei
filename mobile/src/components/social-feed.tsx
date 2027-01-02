import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, EmptyState, PrimaryButton } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { SocialReactions } from '@/components/social-reactions';
import { SocialReplies } from '@/components/social-replies';
import { AppColors as C } from '@/constants/app';
import { socialApi, socialDate, type SocialPost, type SocialScope } from '@/lib/social';

export function SocialCard({ post, onChange }: { post: SocialPost; onChange?: () => void|Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const open = () => router.push({ pathname: '/social-detail', params: { id: post.id } });
  const act = async (type: 'like' | 'follow') => {
    if (busy) return;
    setBusy(true);
    try {
      await socialApi.act(type === 'like' ? { action: 'like', id: post.id, liked: !post.liked } : { action: 'follow', authorId: post.authorId, following: !post.following });
      await onChange?.();
    } catch (error) { Alert.alert('更新できませんでした', error instanceof Error ? error.message : '再度お試しください。'); }
    finally { setBusy(false); }
  };
  return <View style={s.card}>
    <View style={s.row}>
      <Pressable style={[s.row, { flex: 1 }]} onPress={() => router.push({ pathname: '/member/[id]', params: { id: post.authorId } })} accessibilityRole="button">
        <Avatar name={post.authorName} path={post.avatarUrl} size={42} />
        <View style={{ flex: 1 }}><View style={[s.row,{flexWrap:'wrap'}]}><Text style={s.name}>{post.authorName}</Text><Text style={s.meta}>{socialDate(post.createdAt).time}</Text></View><Text style={s.meta}>{[post.company, post.industry].filter(Boolean).join(' ・ ')}</Text></View>
      </Pressable>
      {!post.canEdit && <Pressable disabled={busy} onPress={() => void act('follow')} style={s.pill} accessibilityRole="button"><Text style={s.pillText}>{post.following ? 'フォロー中' : 'フォロー'}</Text></Pressable>}
    </View>
    <Text style={s.meta}>{post.status === 'draft' ? '下書き' : post.visibility === 'public' ? '一般公開' : '会員限定'}　{post.createdAt.slice(0, 10)}</Text>
    <Pressable onPress={open} accessibilityRole="button"><Text style={s.title}>{post.title || '（タイトル未入力）'}</Text><Text numberOfLines={4} style={s.body}>{post.body}</Text>
      {!!post.imageUrl && <RemoteImage path={post.imageUrl} cachePolicy="none" style={s.image} alt="記事添付画像" />}
    </Pressable>
    {post.status === 'published' && <SocialReactions post={post} onChange={()=>onChange?.()} />}
    {post.status === 'published' && <View style={s.row}>
      <Pressable style={s.action} disabled={busy} onPress={() => void act('like')} accessibilityRole="button" accessibilityState={{ selected: post.liked }}><Ionicons name={post.liked ? 'heart' : 'heart-outline'} color={post.liked ? C.accent : C.muted} size={20} /><Text style={s.meta}>いいね {post.likeCount}</Text></Pressable>

    </View>}
    {post.status==='published'&&<SocialReplies post={post} onChange={onChange}/>}
    {post.canEdit && <Pressable onPress={() => router.push({ pathname: '/social-edit', params: { id: post.id } })}><Text style={s.read}>編集する</Text></Pressable>}
  </View>;
}

export function ProfileListThumb({path}:{path:string}){
  const [broken,setBroken]=useState(false);
  return <View style={s.profileBlogThumb}><Ionicons name="document-text-outline" size={25} color="#6a819b"/>{!!path&&!broken&&<RemoteImage path={path} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="none" alt="" onError={()=>setBroken(true)}/>}</View>;
}
function CompactProfileBlog({post}:{post:SocialPost}){
  return <Pressable style={s.profileBlog} accessibilityRole="button" onPress={()=>router.push({pathname:'/social-detail',params:{id:post.id}})}>
    <ProfileListThumb key={post.imageUrl} path={post.imageUrl}/>
    <View style={{flex:1,minWidth:0,gap:5}}><Text style={s.profileBlogTitle} numberOfLines={2}>{post.title||'（タイトル未入力）'}</Text><Text style={s.meta}>{socialDate(post.createdAt).heading}</Text></View>
    <Ionicons name="chevron-forward" size={16} color={C.blueDark}/>
  </Pressable>;
}
export function SocialList({ scope = 'all', authorId, q = '',compact=false }: { scope?: SocialScope; authorId?: string; q?: string;compact?:boolean }) {
  const [items, setItems] = useState<SocialPost[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const load = useCallback(async (cursor?: string) => {
    const sequence = ++generation.current;
    setLoading(true); setError('');
    try {
      const result = await socialApi.list({ scope, authorId, q, cursor });
      if (generation.current !== sequence) return;
      setItems(old => cursor ? [...old, ...result.posts.filter(p => !old.some(item => item.id === p.id))] : result.posts);
      setNext(result.nextCursor);
    } catch (e) { if (generation.current === sequence) setError(e instanceof Error ? e.message : '読み込めませんでした。'); }
    finally { if (generation.current === sequence) setLoading(false); }
  }, [scope, authorId, q]);
  useFocusEffect(useCallback(() => {
    setItems([]); setNext(null);
    void load();
    return () => { ++generation.current; };
  }, [load]));
  return <View style={{ gap: compact?8:0,backgroundColor:compact?undefined:'#fff' }}>
    {items.map((post,index) => {
      const date=socialDate(post.createdAt);
      const showDate=(scope==='all' || scope==='following') && !!date.key && (index===0 || socialDate(items[index-1].createdAt).key!==date.key);
      return <Fragment key={post.id}>{!compact&&index>0&&<View style={s.postDivider}/ >}{showDate&&<Text accessibilityRole="header" style={s.dateHeading}>{date.heading}</Text>}{compact?<CompactProfileBlog key={post.imageUrl} post={post}/>:<SocialCard post={post} onChange={() => load()} />}</Fragment>;
    })}
    {loading && <Text style={s.meta}>読み込んでいます…</Text>}
    {!!error && <EmptyState title="記事を読み込めませんでした" text={error} action={<PrimaryButton label="再試行" onPress={() => void load()} />} />}
    {!error && !loading && !items.length && <EmptyState title="まだ記事がありません" text={scope === 'following' ? '会員をフォローすると、活動ブログが表示されます。' : '新しい活動ブログがここに表示されます。'} />}
    {next && !loading && <PrimaryButton label="さらに表示" onPress={() => void load(next)} />}
  </View>;
}

const s = StyleSheet.create({
  profileBlog:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#fff',borderRadius:10,padding:8,borderWidth:1,borderColor:C.line,minHeight:72},
  profileBlogThumb:{width:81,aspectRatio:3/2,borderRadius:8,backgroundColor:'#e8eff5',justifyContent:'center',alignItems:'center',overflow:'hidden'},
  profileBlogTitle:{fontSize:14,fontWeight:'800',color:C.ink},
  dateHeading: { color:C.muted,fontSize:14,fontWeight:'800',marginTop:4 },
  postDivider:{height:StyleSheet.hairlineWidth,backgroundColor:C.line},
  card: { padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { color: C.ink, fontSize: 15, fontWeight: '800' },
  title: { fontSize: 19, color: C.ink, fontWeight: '800', marginBottom: 6 },
  body: { color: C.ink, fontSize: 15, lineHeight: 23 },
  meta: { color: C.muted, fontSize: 12 },
  pill: { backgroundColor: C.paleBlue, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  pillText: { color: C.blueDark, fontSize: 12, fontWeight: '800' },
  image: { height: 176, marginTop: 12, borderRadius: 12 },
  read: { marginTop: 7, fontWeight: '800', color: C.blue },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingRight: 14 },
});
