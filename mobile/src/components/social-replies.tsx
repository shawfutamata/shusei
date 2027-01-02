import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { SocialReactions } from '@/components/social-reactions';
import { AppColors as C } from '@/constants/app';
import { socialApi, socialDate, type SocialPost, type SocialComment } from '@/lib/social';
import { useBoard } from '@/lib/board-store';
import { useAuth } from '@/lib/auth';
export function SocialReplies({post:initial,onChange}:{post:SocialPost;onChange?:()=>void|Promise<void>}){
 const {stats}=useBoard(),{user}=useAuth();
 const [open,setOpen]=useState(false),[current,setCurrent]=useState<SocialPost|null>(null);
 const post=current??initial,c=post.latestComment;
 const selfName=stats?.displayName||user?.displayName||'会員',selfAvatar=stats?.avatarUrl||'';
 return <View style={s.preview}>
 <Pressable style={s.row} accessibilityRole="button" onPress={()=>setOpen(true)}>{c&&<Avatar name={c.authorName} path={c.avatarUrl} size={27}/>}<Text style={s.link}>{post.commentCount}件の返信</Text>{c&&<Text style={s.meta}>{socialDate(c.createdAt).key} {socialDate(c.createdAt).time}</Text>}</Pressable>
 {c&&<Pressable style={s.row} accessibilityRole="button" onPress={()=>setOpen(true)}><Avatar name={c.authorName} path={c.avatarUrl} size={27}/><Text numberOfLines={1} style={[s.meta,{flex:1}]}><Text style={{fontWeight:'800'}}>{c.authorName}</Text> {c.body}</Text></Pressable>}
 <Pressable style={s.row} accessibilityRole="button" onPress={()=>setOpen(true)}><Avatar name={selfName} path={selfAvatar} size={27}/><Text style={s.meta}>返信する...</Text></Pressable>
 {open&&<ReplySheet initial={post} selfName={selfName} selfAvatar={selfAvatar} close={()=>setOpen(false)} onChange={next=>{setCurrent(next);void onChange?.()}}/>}
 </View>
}
function ReplySheet({initial,selfName,selfAvatar,close,onChange}:{initial:SocialPost;selfName:string;selfAvatar:string;close:()=>void;onChange:(next:SocialPost)=>void}){
 const {height}=useWindowDimensions();const [post,setPost]=useState<SocialPost|null>(null),[comments,setComments]=useState<SocialComment[]>([]),[body,setBody]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reportId,setReportId]=useState(''),[reason,setReason]=useState(''),[details,setDetails]=useState('');
 const lock=useRef(false),sequence=useRef(0);
 const load=useCallback(async()=>{const gen=++sequence.current;const result=await socialApi.detail(initial.id);if(sequence.current!==gen)return;setPost(result.post);setComments(result.comments);return result.post},[initial.id]);
 useEffect(()=>{void load().catch(e=>setError(e instanceof Error?e.message:'読み込めませんでした。'));return()=>{sequence.current++}},[load]);
 function dismiss(){if(lock.current)return;if(body.trim()||details.trim()){Alert.alert('入力中の内容を破棄しますか？','',[{text:'戻る',style:'cancel'},{text:'閉じる',style:'destructive',onPress:close}]);return}close()}
 async function action(input:Parameters<typeof socialApi.act>[0]){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await socialApi.act(input);if(input.action==='comment')setBody('');if(input.action==='report'){setReportId('');setReason('');setDetails('');Alert.alert('報告を受け付けました');}const next=await load();if(next)onChange(next)}catch(e){setError(e instanceof Error?e.message:'操作に失敗しました。')}finally{lock.current=false;setBusy(false)}}
 return <Modal visible transparent animationType="slide" onRequestClose={dismiss}><KeyboardAvoidingView style={s.overlay} behavior={Platform.OS==='ios'?'padding':undefined}><Pressable style={StyleSheet.absoluteFill} accessibilityLabel="返信を閉じる" onPress={dismiss}/><SafeAreaView edges={['bottom','left','right']} style={[s.sheet,{height:height*.84}]} accessibilityViewIsModal onAccessibilityEscape={dismiss}>
 <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel="閉じる" style={s.close} onPress={dismiss}><Ionicons name="close" size={25} color={C.ink}/></Pressable><Text style={s.heading}>返信</Text><Text style={s.meta}>活動ブログ</Text></View>
 <ScrollView style={{flex:1}} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
 {!post?<Text style={s.meta}>{error||'返信を読み込んでいます…'}</Text>:<>
 <View style={s.row}><Avatar name={post.authorName} path={post.avatarUrl} size={35}/><Text style={s.name}>{post.authorName}</Text><Text style={[s.meta,{marginLeft:'auto'}]}>{socialDate(post.createdAt).key} {socialDate(post.createdAt).time}</Text></View>
 <View style={s.original}><Text style={s.name}>{post.title}</Text><Text style={s.body}>{post.body}</Text>{!!post.imageUrl&&<RemoteImage path={post.imageUrl} cachePolicy="none" contentFit="contain" alt="記事添付画像" style={{height:230,borderRadius:10}}/>}</View>
 <SocialReactions post={post} onChange={async()=>{const next=await load();if(next)onChange(next)}}/>
 <Text style={s.meta}>コメント {post.commentCount}件</Text>{comments.length===0&&<Text style={s.meta}>まだ返信はありません。</Text>}
 {comments.map(c=><View key={c.id} style={s.comment}><Avatar name={c.authorName} path={c.avatarUrl} size={29}/><View style={{flex:1,gap:4}}><Text style={s.name}>{c.authorName}</Text><Text style={s.meta}>{socialDate(c.createdAt).key} {socialDate(c.createdAt).time}</Text><Text style={s.body}>{c.body}</Text></View>{c.canDelete?<Pressable accessibilityRole="button" disabled={busy} onPress={()=>Alert.alert('コメントを削除しますか？','',[{text:'キャンセル',style:'cancel'},{text:'削除する',style:'destructive',onPress:()=>void action({action:'deleteComment',commentId:c.id})}])}><Text style={s.link}>削除</Text></Pressable>:<Pressable accessibilityRole="button" onPress={()=>setReportId(c.id)}><Text style={s.link}>報告</Text></Pressable>}</View>)}
 {!!reportId&&<View style={s.original}><Text style={s.name}>コメントを報告する</Text><Text style={s.meta}>報告は投稿者に表示されません。</Text>{['不適切な内容','迷惑行為・スパム','その他'].map(r=><Pressable key={r} onPress={()=>setReason(r)} accessibilityRole="button"><Text style={s.link}>{reason===r?'● ':'○ '}{r}</Text></Pressable>)}<TextInput style={s.input} value={details} onChangeText={setDetails} multiline maxLength={1000} placeholder="補足（任意）"/><Pressable disabled={!reason||busy} onPress={()=>void action({action:'report',id:post.id,commentId:reportId,reason,details})}><Text style={s.link}>運営に報告する</Text></Pressable><Pressable onPress={()=>{setReportId('');setReason('');setDetails('')}}><Text style={s.meta}>キャンセル</Text></Pressable></View>}
 </>}
 </ScrollView>{!!error&&!!post&&<Text style={{color:C.accentInk,padding:8}}>{error}</Text>}
 <View style={s.composer}><Avatar name={selfName} path={selfAvatar} size={33}/><TextInput accessibilityLabel="コメントを書く" style={[s.input,{flex:1}]} value={body} onChangeText={setBody} placeholder="返信する..." multiline maxLength={1500} editable={!!post&&!busy}/><Pressable accessibilityRole="button" accessibilityLabel="コメントを投稿" disabled={!post||busy||!body.trim()} style={[s.send,{opacity:(!post||busy||!body.trim())?0.4:1}]} onPress={()=>post&&void action({action:'comment',id:post.id,body:body.trim()})}><Text style={{fontWeight:'800',color:'#fff'}}>送信</Text></Pressable></View>
 </SafeAreaView></KeyboardAvoidingView></Modal>
}
const s=StyleSheet.create({preview:{gap:7,paddingVertical:4},row:{flexDirection:'row',alignItems:'center',gap:8,minHeight:34},link:{color:C.blueDark,fontSize:13,fontWeight:'800'},meta:{color:C.muted,fontSize:11},name:{color:C.ink,fontWeight:'800',fontSize:14},body:{color:C.ink,fontSize:14,lineHeight:22},overlay:{flex:1,justifyContent:'flex-end',alignItems:'center',backgroundColor:'#15283f66'},sheet:{width:'97%',maxWidth:480,maxHeight:'100%',borderRadius:24,backgroundColor:'#fff',marginBottom:6,overflow:'hidden'},header:{alignItems:'center',justifyContent:'center',minHeight:62,borderBottomWidth:1,borderBottomColor:C.line,gap:3},close:{position:'absolute',left:12,width:38,height:38,borderWidth:1,borderColor:C.line,borderRadius:19,alignItems:'center',justifyContent:'center'},heading:{color:C.ink,fontSize:17,fontWeight:'900'},scroll:{padding:12,gap:10},original:{marginLeft:25,borderWidth:1,borderColor:C.line,borderRadius:12,padding:11,gap:8},comment:{flexDirection:'row',gap:8,borderBottomWidth:1,borderBottomColor:C.line,paddingVertical:8},composer:{flexDirection:'row',alignItems:'center',gap:8,padding:10,borderTopWidth:1,borderTopColor:C.line},input:{borderRadius:20,minHeight:44,maxHeight:95,borderWidth:1,borderColor:C.line,backgroundColor:'#f6f8fb',paddingHorizontal:12,paddingVertical:9,color:C.ink,fontSize:16},send:{borderRadius:13,padding:12,backgroundColor:C.blueDark}});
