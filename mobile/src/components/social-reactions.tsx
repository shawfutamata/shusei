import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, Modal, Pressable, StyleSheet, Text, View, type ViewToken } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppColors as C } from '@/constants/app';
import { socialApi, type SocialPost } from '@/lib/social';
import { socialStamps, socialEmoji, isSocialStamp, socialStampPath, reactionLabel } from '@/constants/social-stamps';
import { Image } from 'expo-image';
import { apiBaseUrl } from '@/lib/api';
import { serviceUrl } from '@/constants/brand';
const rowsOf=(items:readonly string[],columns:number)=>Array.from({length:Math.ceil(items.length/columns)},(_,i)=>items.slice(i*columns,i*columns+columns));
// 画像のスタンプは大きく、従来の絵文字は密度を保つ。同じスクロール一覧。
const pickerRows=[...rowsOf(socialStamps,3),...rowsOf([...new Set(socialEmoji)],6)];
const viewabilityConfig={itemVisiblePercentThreshold:25};
function ReactionVisual({id,still,size}:{id:string;still:boolean;size:number}){return isSocialStamp(id)?<Image source={{uri:(apiBaseUrl||serviceUrl)+socialStampPath(id,still)}} style={{width:size,height:size}} contentFit="contain" autoplay={!still} alt=""/>:<Text style={{fontSize:size}}>{id}</Text>;}
export function SocialReactions({ post, onChange }: {post: SocialPost;onChange:()=>void|Promise<void>}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [still,setStill]=useState(true);
  useEffect(()=>{let alive=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(alive)setStill(v)});const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setStill);return()=>{alive=false;listener.remove()}},[]);
  const lock=useRef(false);
  // 一覧は1つのまま、仮想化し画面に見えるGIF以外は静止画にする。
  const [visibleIds,setVisibleIds]=useState<Set<string>>(()=>new Set());
  const onViewableItemsChanged=useCallback(({viewableItems}:{viewableItems:ViewToken[]})=>setVisibleIds(new Set(viewableItems.filter(x=>x.isViewable).flatMap(x=>x.item as string[]))),[]);
  const choose=async(e:string)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{await socialApi.act({action:'react',id:post.id,emoji:e,reacted:!post.reactions?.find(r=>r.emoji===e)?.reacted}); await onChange();setOpen(false);}
    catch(error){Alert.alert('スタンプを更新できませんでした',error instanceof Error?error.message:'');}
    finally{lock.current=false;setBusy(false);}
  };
  return <View style={{gap:7}}>
    <View style={s.row}>
      {(post.reactions||[]).map(r=><Pressable key={r.emoji} disabled={busy} style={[s.chip,r.reacted&&s.on]} accessibilityRole="button" accessibilityState={{selected:r.reacted}} accessibilityLabel={reactionLabel(r.emoji)+' '+r.count+'件'} onPress={()=>void choose(r.emoji)}><ReactionVisual id={r.emoji} still={still} size={isSocialStamp(r.emoji)?38:17}/><Text style={s.text}>{r.count}</Text></Pressable>)}
      <Pressable disabled={busy} style={s.chip} onPress={()=>setOpen(!open)} accessibilityRole="button"><Ionicons name="happy-outline" color={C.muted} size={18}/><Text style={{color:C.muted,fontSize:12}}>スタンプ</Text></Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="絵文字ピッカーを閉じる" onPress={()=>setOpen(false)}/>
        <View style={s.picker}>
          <View style={[s.row,{justifyContent:'space-between'}]}><Text style={{fontWeight:'800',color:C.ink}}>絵文字スタンプを選ぶ</Text><Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={()=>setOpen(false)} style={{padding:8}}><Ionicons name="close" size={24} color={C.muted}/></Pressable></View>
          {open&&<FlatList data={pickerRows} keyExtractor={row=>row[0]!} style={{maxHeight:360}} keyboardShouldPersistTaps="handled" initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3} viewabilityConfig={viewabilityConfig} onViewableItemsChanged={onViewableItemsChanged} extraData={visibleIds} renderItem={({item:row})=><View style={s.gridRow}>{row.map(e=><Pressable key={e} disabled={busy} style={[s.emoji,isSocialStamp(e)&&s.stamp,post.reactions?.some(r=>r.emoji===e&&r.reacted)&&s.on]} onPress={()=>void choose(e)} accessibilityRole="button" accessibilityLabel={reactionLabel(e)}><ReactionVisual id={e} still={still||!visibleIds.has(e)} size={isSocialStamp(e)?70:27}/></Pressable>)}</View>}/>}
        </View>
      </View>
    </Modal>
  </View>;
}
const s=StyleSheet.create({gridRow:{flexDirection:"row",justifyContent:"center",gap:3,marginBottom:4},row:{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'},chip:{borderRadius:18,padding:7,borderWidth:1,borderColor:C.line,backgroundColor:'#fff',flexDirection:'row',gap:4,alignItems:'center'},on:{borderColor:C.blue,backgroundColor:C.paleBlue},text:{fontSize:14,color:C.ink},overlay:{flex:1,backgroundColor:'rgba(7,15,30,.55)',alignItems:'center',justifyContent:'center',padding:18},picker:{padding:14,borderWidth:1,borderColor:C.line,backgroundColor:'#fff',borderRadius:16,gap:10,width:'100%',maxWidth:420,maxHeight:'85%'},stamp:{flexBasis:'31%',maxWidth:86,height:76},emoji:{flexBasis:'15.6%',maxWidth:42,height:42,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'transparent',borderRadius:9}});
