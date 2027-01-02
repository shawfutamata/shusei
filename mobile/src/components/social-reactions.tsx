import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type ViewToken } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg,{Path} from 'react-native-svg';
import { AppColors as C } from '@/constants/app';
import { socialApi, type SocialPost } from '@/lib/social';
import { socialStamps, socialEmoji, isSocialStamp, socialStampPath, reactionLabel } from '@/constants/social-stamps';
import { Image } from 'expo-image';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
import { useAuth } from '@/lib/auth';
type StampTab='all'|'recent'|'original'|'emoji';
const tabs:[StampTab,string][]=[['all','すべて'],['recent','よく使う'],['original','オリジナル'],['emoji','絵文字']];
const popularEmoji=['👍','👏','😊','😂','😍','💖','✨','❤️','🙏','🎉'];
const stampHistory=new Map<string,string[]>();
const hints:Record<string,string>={'👍':'いいね OK 親指','👏':'拍手 すごい','😊':'笑顔 にこにこ','😂':'笑い 爆笑','😍':'好き ハート','💖':'ハート 好き','❤️':'ハート 愛','✨':'キラキラ 星','🙏':'ありがとう お願い','🎉':'おめでとう お祝い','🥰':'好き 笑顔','🤝':'握手 協力','🔥':'炎 火','🎂':'誕生日 ケーキ','☕':'コーヒー','🐱':'猫 ねこ'};
type Row={key:string;title?:string;ids?:string[]};
const rowsOf=(title:string,items:readonly string[]):Row[]=>items.length?[{key:title,title},...Array.from({length:Math.ceil(items.length/6)},(_,i)=>({key:title+i,ids:items.slice(i*6,i*6+6)}))]:[];
const viewabilityConfig={itemVisiblePercentThreshold:25};
function ReactionVisual({id,still,size,glyphSize}:{id:string;still:boolean;size:number;glyphSize?:number}){return isSocialStamp(id)?<Image source={{uri:(apiBaseUrl||serviceUrl)+socialStampPath(id,still)}} style={{width:size,height:size}} contentFit="contain" autoplay={!still} alt=""/>:<View style={{width:size,height:glyphSize?20:size,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:glyphSize??size*.78,lineHeight:glyphSize?20:size*1.02}}>{id}</Text></View>;}
export function SocialReactions({ post, onChange }: {post: SocialPost;onChange:()=>void|Promise<void>}) {
  const {user}=useAuth();
  const memberId=user?.userId??'';
  const {width,height}=useWindowDimensions();
  const cell=Math.min(69,Math.floor((Math.min(width,480)-30-5*5)/6));
  const [open,setOpen]=useState(false),[tab,setTab]=useState<StampTab>('all'),[query,setQuery]=useState('');
  const [busy,setBusy]=useState(false),[still,setStill]=useState(true);
  const list=useRef<FlatList<Row>>(null);
  useEffect(()=>{let alive=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(alive)setStill(v)});const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setStill);return()=>{alive=false;listener.remove()}},[]);
  const lock=useRef(false);
  const [visibleIds,setVisibleIds]=useState<Set<string>>(()=>new Set());
  const onViewableItemsChanged=useCallback(({viewableItems}:{viewableItems:ViewToken[]})=>setVisibleIds(new Set(viewableItems.filter(x=>x.isViewable).flatMap(x=>(x.item as Row).ids??[]))),[]);
  const recent=[...new Set([...(stampHistory.get(memberId)||[]),...(post.reactions??[]).filter(r=>r.reacted).map(r=>r.emoji)])];
  const emojis=[...new Set<string>(socialEmoji)],q=query.trim().toLocaleLowerCase('ja');
  const rows=q?rowsOf('検索結果',(tab==='recent'?recent:tab==='original'?socialStamps:tab==='emoji'?emojis:[...socialStamps,...emojis]).filter(id=>(reactionLabel(id)+' '+(hints[id]||'')).toLocaleLowerCase('ja').includes(q))):tab==='recent'?rowsOf('よく使う',recent):tab==='original'?rowsOf('オリジナルスタンプ',socialStamps):tab==='emoji'?rowsOf('絵文字',emojis):[...rowsOf('よく使う',recent),...rowsOf('定番の絵文字',popularEmoji.filter(x=>!recent.includes(x))),...rowsOf('オリジナルスタンプ',socialStamps.filter(x=>!recent.includes(x))),...rowsOf('絵文字',emojis.filter(x=>!recent.includes(x)&&!popularEmoji.includes(x)))];
  const close=()=>setOpen(false);
  const choose=async(e:string)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);
    const reacted=!post.reactions?.find(r=>r.emoji===e)?.reacted;
    try{await socialApi.act({action:'react',id:post.id,emoji:e,reacted});if(reacted&&memberId)stampHistory.set(memberId,[e,...(stampHistory.get(memberId)||[]).filter(x=>x!==e)].slice(0,18));await onChange();close();}
    catch(error){Alert.alert('スタンプを更新できませんでした',error instanceof Error?error.message:'');}
    finally{lock.current=false;setBusy(false);}
  };
  return <View style={{gap:7}}>
    <View style={s.row}>
      {(post.reactions||[]).map(r=><Pressable key={r.emoji} disabled={busy} style={s.fixedChip} accessibilityRole="button" accessibilityState={{selected:r.reacted}} accessibilityLabel={reactionLabel(r.emoji)+' '+r.count+'件'} onPress={()=>void choose(r.emoji)}><View pointerEvents="none" style={[s.chipFrame,r.reacted&&s.on]}/><ReactionVisual id={r.emoji} still={still} size={16} glyphSize={16}/><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={s.count}>{r.count}</Text></Pressable>)}
      <Pressable disabled={busy} style={s.fixedChip} onPress={()=>{setTab('all');setQuery('');setOpen(true)}} accessibilityRole="button" accessibilityLabel="スタンプを選ぶ"><View pointerEvents="none" style={s.chipFrame}/><Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M19.8 12.7a8.3 8.3 0 1 1-8.5-8.4"/><Path d="M8.2 10h.1m6-.1h.1M8.3 14.2c1.4 2.2 4.6 2.2 6 0M18 2.5v6m-3-3h6"/></Svg></Pressable>
    </View>
    <Modal visible={open} transparent animationType={still?'none':'slide'} onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="スタンプ選択を閉じる" onPress={close}/>
        <SafeAreaView edges={['bottom','left','right']} style={[s.picker,{height:height*.72}]} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={s.grip}/>
          <View style={[s.row,{justifyContent:'space-between'}]}><Text accessibilityRole="header" style={s.title}>スタンプを選ぶ</Text><Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={close} style={s.close}><Ionicons name="close" size={23} color={C.muted}/></Pressable></View>
          <View style={s.tabs}>{tabs.map(([id,label])=><Pressable key={id} style={[s.tab,tab===id&&s.active]} accessibilityRole="button" accessibilityState={{selected:tab===id}} onPress={()=>{setTab(id);list.current?.scrollToOffset({offset:0,animated:false})}}><Text style={[s.tabText,tab===id&&{color:C.blue}]} numberOfLines={1}>{label}</Text></Pressable>)}</View>
          <View style={s.search}><Ionicons name="search" size={20} color={C.muted}/><TextInput style={s.searchInput} value={query} onChangeText={v=>{setQuery(v);list.current?.scrollToOffset({offset:0,animated:false})}} placeholder="スタンプ・絵文字を検索" accessibilityLabel="スタンプを検索" placeholderTextColor={C.muted} returnKeyType="search"/></View>
          {open&&<FlatList ref={list} data={rows} keyExtractor={row=>row.key} style={{flex:1}} keyboardShouldPersistTaps="handled" initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3} viewabilityConfig={viewabilityConfig} onViewableItemsChanged={onViewableItemsChanged} extraData={visibleIds} ListEmptyComponent={<Text style={s.empty}>{q?'該当するスタンプ・絵文字がありません。':'使ったスタンプがこちらに表示されます。'}</Text>} renderItem={({item:row})=>row.title?<Text style={s.section}>{row.title}</Text>:<View style={s.gridRow}>{row.ids?.map(e=><Pressable key={e} disabled={busy} style={[s.emoji,{width:cell,height:cell},post.reactions?.some(r=>r.emoji===e&&r.reacted)&&s.on]} onPress={()=>void choose(e)} accessibilityRole="button" accessibilityLabel={reactionLabel(e)} accessibilityState={{selected:!!post.reactions?.some(r=>r.emoji===e&&r.reacted)}}><ReactionVisual id={e} still={still||!visibleIds.has(e)} size={Math.max(28,cell-6)}/></Pressable>)}</View>}/>}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}
const s=StyleSheet.create({gridRow:{flexDirection:'row',gap:5,marginBottom:5},row:{flexDirection:'row',flexWrap:'wrap',gap:0,alignItems:'center'},chip:{borderRadius:18,padding:7,borderWidth:1,borderColor:C.line,backgroundColor:'#fff',flexDirection:'row',gap:4,alignItems:'center'},fixedChip:{width:44,height:44,paddingHorizontal:4,gap:3,position:'relative',flexDirection:'row',alignItems:'center',justifyContent:'center'},chipFrame:{position:'absolute',top:8.5,bottom:8.5,left:2,right:2,borderRadius:999,borderWidth:1,borderColor:C.line,backgroundColor:'#fff'},on:{borderColor:C.blue,backgroundColor:C.paleBlue},count:{fontSize:10,color:C.ink,width:13,textAlign:'center'},overlay:{flex:1,backgroundColor:'rgba(13,24,36,.43)',justifyContent:'flex-end',alignItems:'center'},picker:{paddingHorizontal:15,paddingTop:8,backgroundColor:'#fff',borderTopLeftRadius:22,borderTopRightRadius:22,gap:9,width:'100%',maxWidth:480,maxHeight:'100%'},grip:{width:34,height:4,borderRadius:8,backgroundColor:'#d4dce3',alignSelf:'center'},title:{fontSize:16,fontWeight:'800',color:C.ink},close:{width:36,height:36,borderRadius:18,backgroundColor:'#edf1f5',alignItems:'center',justifyContent:'center'},tabs:{flexDirection:'row',gap:5},tab:{flex:1,minHeight:39,borderRadius:24,backgroundColor:'#f4f6f8',alignItems:'center',justifyContent:'center'},active:{backgroundColor:'#e0ecf7'},tabText:{fontSize:12,fontWeight:'800',color:C.muted},search:{flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:12,borderRadius:25,backgroundColor:'#eff3f6',minHeight:43},searchInput:{flex:1,minHeight:43,fontSize:16,color:C.ink},section:{fontSize:13,fontWeight:'800',color:C.muted,marginTop:10,marginBottom:8},empty:{fontSize:13,color:C.muted,padding:20,textAlign:'center'},emoji:{alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#e2e9ef',borderRadius:10,backgroundColor:'#fff'}});
