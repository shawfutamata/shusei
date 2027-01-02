import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { SocialReactions } from '@/components/social-reactions';
import { AppColors as C } from '@/constants/app';
import { canSharePost, socialApi, type SocialPost, type SocialComment } from '@/lib/social';

export default function SocialDetailScreen() {
  const { id } = useLocalSearchParams<{id:string}>();
  const [post,setPost] = useState<SocialPost|null>(null);
  const [comments,setComments] = useState<SocialComment[]>([]);
  const [body,setBody] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [report,setReport] = useState(false);
  const [reportComment,setReportComment] = useState<string|undefined>();
  const [reason,setReason] = useState('不適切な内容');
  const [details,setDetails] = useState('');
  const lock=useRef(false);
  const sequence=useRef(0);
  const load = useCallback(async () => {
    const generation=++sequence.current;
    setError('');
    try { const result=await socialApi.detail(id); if(sequence.current===generation){setPost(result.post);setComments(result.comments);} }
    catch(e){if(sequence.current===generation){setPost(null);setError(e instanceof Error ? e.message:'読み込めませんでした。');}}
  },[id]);
  useFocusEffect(useCallback(()=>{setPost(null);void load();return()=>{++sequence.current;};},[load]));
  async function act(action:Parameters<typeof socialApi.act>[0], after?:()=>void) {
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{await socialApi.act(action);after?.();if(action.action!=='delete')await load();}
    catch(e){Alert.alert('操作できませんでした',e instanceof Error?e.message:'');}
    finally{lock.current=false;setBusy(false);}
  }
  async function share() {
    if(!post || !canSharePost(post))return;
    // 再読込して、共有直前にも一般公開中であることを確認。会員限定に変わっていたら共有しない。
    try {
      const latest=(await socialApi.detail(post.id)).post;
      if(!canSharePost(latest)){setPost(latest);Alert.alert('共有できません','この記事は一般公開されていません。');return;}
      await Share.share({title:latest.title,message:latest.title+'\n'+latest.shareUrl});
    }catch(e){Alert.alert('共有できませんでした',e instanceof Error?e.message:'');}
  }
  return <Screen><BackBar title="活動ブログ" />
    {!post ? <><Text style={s.meta}>{error || '読み込んでいます…'}</Text>{!!error&&<PrimaryButton label="再試行" onPress={()=>void load()}/>}</> : <>
      <View style={s.row}><Pressable style={[s.row,{flex:1}]} onPress={()=>router.push({pathname:'/member/[id]',params:{id:post.authorId}})}><Avatar name={post.authorName} path={post.avatarUrl} size={48}/><View style={{flex:1}}><Text style={s.name}>{post.authorName}</Text><Text style={s.meta}>{[post.company,post.industry].filter(Boolean).join(' ・ ')}</Text></View></Pressable>
      {!post.canEdit&&<Pressable disabled={busy} onPress={()=>void act({action:'follow',authorId:post.authorId,following:!post.following})} style={s.option}><Text style={s.link}>{post.following?'フォロー中':'フォロー'}</Text></Pressable>}</View>
      <Text style={s.meta}>{post.status==='draft'?'下書き':post.visibility==='public'?'一般公開':'会員限定'}　{post.createdAt.slice(0,10)}</Text>
      <Text style={s.title}>{post.title}</Text>
      {!!post.imageUrl&&<RemoteImage path={post.imageUrl} cachePolicy="none" style={s.image} contentFit="contain" alt="記事添付画像"/>}
      <Text selectable style={s.body}>{post.body}</Text>
      {post.status==='published'&&<SocialReactions post={post} onChange={load}/>}
      {post.status==='published'&&<View style={s.row}>
        <Pressable style={s.option} disabled={busy} onPress={()=>void act({action:'like',id:post.id,liked:!post.liked})}><Text style={s.link}>{post.liked?'♥':'♡'} いいね {post.likeCount}</Text></Pressable>
        {canSharePost(post)&&<Pressable style={s.option} onPress={()=>void share()}><Text style={s.link}>SNSで共有</Text></Pressable>}
        {!post.canEdit&&<Pressable style={s.option} onPress={()=>{setReportComment(undefined);setReport(!report);}}><Text style={s.link}>報告する</Text></Pressable>}
      </View>}
      {post.canEdit&&<View style={s.row}><Pressable style={s.option} onPress={()=>router.push({pathname:'/social-edit',params:{id:post.id}})}><Text style={s.link}>編集する</Text></Pressable><Pressable style={s.option} disabled={busy} onPress={()=>Alert.alert('記事を削除しますか？','元に戻せません。',[{text:'キャンセル',style:'cancel'},{text:'削除する',style:'destructive',onPress:()=>void act({action:'delete',id:post.id},()=>router.replace('/(tabs)/feed'))}])}><Text style={{color:C.accentInk}}>削除する</Text></Pressable></View>}
      {post.status==='published'&&<>
        <Text style={s.name}>コメント {comments.length}件</Text>
        {comments.map(comment=><View key={comment.id} style={s.card}><Text style={s.name}>{comment.authorName}</Text><Text style={s.meta}>{comment.createdAt.slice(0,10)}</Text><Text style={s.body}>{comment.body}</Text>{comment.canDelete&&<Pressable disabled={busy} onPress={()=>Alert.alert('コメントを削除しますか？','',[{text:'キャンセル',style:'cancel'},{text:'削除する',style:'destructive',onPress:()=>void act({action:'deleteComment',commentId:comment.id})}])}><Text style={s.link}>コメントを削除</Text></Pressable>}{!comment.canDelete&&<Pressable disabled={busy} onPress={()=>{setReportComment(comment.id);setReport(true);}}><Text style={s.link}>コメントを報告</Text></Pressable>}</View>)}
        <TextInput style={s.input} value={body} onChangeText={setBody} editable={!busy} multiline maxLength={1500} placeholder="コメントを書く" accessibilityLabel="コメント"/>
        <PrimaryButton disabled={busy||!body.trim()} label="コメントを投稿" onPress={()=>void act({action:'comment',id:post.id,body:body.trim()},()=>setBody(''))}/>
      </>}
      {report&&<View style={s.card}>
        <Text style={s.name}>{reportComment ? 'コメントを報告する' : 'この記事を報告する'}</Text>
        {['不適切な内容','迷惑行為・スパム','その他'].map(r=><Pressable key={r} onPress={()=>setReason(r)} style={s.option}><Text style={s.link}>{reason===r?'● ':'○ '}{r}</Text></Pressable>)}
        <TextInput style={s.input} value={details} onChangeText={setDetails} multiline maxLength={500} placeholder="詳細（任意）" accessibilityLabel="報告の詳細"/>
        <PrimaryButton disabled={busy} label="報告を送信" onPress={()=>void act({action:'report',id:post.id,commentId:reportComment,reason,details:details.trim()},()=>{setReport(false);setReportComment(undefined);setDetails('');Alert.alert('報告を受け付けました');})}/>
      </View>}
    </>}
  </Screen>;
}
const s=StyleSheet.create({row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},title:{color:C.ink,fontSize:25,fontWeight:'900',lineHeight:34},name:{color:C.ink,fontSize:16,fontWeight:'800'},meta:{color:C.muted,fontSize:12},body:{color:C.ink,fontSize:16,lineHeight:26},image:{height:260,borderRadius:12},option:{padding:10,borderWidth:1,borderColor:C.line,borderRadius:10,backgroundColor:'#fff'},link:{color:C.blueDark,fontWeight:'700',fontSize:13},card:{backgroundColor:'#fff',borderRadius:12,padding:12,gap:8,borderWidth:1,borderColor:C.line},input:{minHeight:80,textAlignVertical:'top',backgroundColor:'#fff',borderColor:C.line,borderWidth:1,borderRadius:10,padding:12,color:C.ink}});
