import { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppColors as C } from '@/constants/app';
import { socialApi, type SocialPost } from '@/lib/social';
const emojiGroups = [
  ['気持ち',['👍','❤️','😍','🥰','😊','😂','👏','🙌','🎉','🔥','😮','🤔','😢','🙏','💪','✨','💯','😎','🤝','💖','🙂','🫶']],
  ['仕事・応援',['🚀','💡','🏆','💼','📈','🎯','✅','⭐','🌟','💎','☀️','🌈','🎊','🍀','🤩','💐','🎁','📣','✌️','💫']],
  ['食べ物・日常',['☕','🍰','🍕','🍙','🍜','🍣','🍺','🥂','🍷','🎂','🌸','🌻','🍵','🍓','🐶','🐱','🐾','🎵','🕊️','🌿']],
] as const;
export function SocialReactions({ post, onChange }: {post: SocialPost;onChange:()=>void|Promise<void>}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [group,setGroup]=useState(0);
  const lock=useRef(false);
  const choose=async(e:string)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{await socialApi.act({action:'react',id:post.id,emoji:e,reacted:!post.reactions?.find(r=>r.emoji===e)?.reacted}); await onChange();setOpen(false);}
    catch(error){Alert.alert('スタンプを更新できませんでした',error instanceof Error?error.message:'');}
    finally{lock.current=false;setBusy(false);}
  };
  return <View style={{gap:7}}>
    <View style={s.row}>
      {(post.reactions||[]).map(r=><Pressable key={r.emoji} disabled={busy} style={[s.chip,r.reacted&&s.on]} accessibilityRole="button" accessibilityState={{selected:r.reacted}} accessibilityLabel={r.emoji+' '+r.count+'件'} onPress={()=>void choose(r.emoji)}><Text style={s.text}>{r.emoji} {r.count}</Text></Pressable>)}
      <Pressable disabled={busy} style={s.chip} onPress={()=>setOpen(!open)} accessibilityRole="button"><Ionicons name="happy-outline" color={C.muted} size={18}/><Text style={{color:C.muted,fontSize:12}}>スタンプ</Text></Pressable>
    </View>
    <Modal visible={open} transparent animationType="fade" onRequestClose={()=>setOpen(false)}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="絵文字ピッカーを閉じる" onPress={()=>setOpen(false)}/>
        <View style={s.picker}>
          <View style={[s.row,{justifyContent:'space-between'}]}><Text style={{fontWeight:'800',color:C.ink}}>絵文字スタンプを選ぶ</Text><Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={()=>setOpen(false)} style={{padding:8}}><Ionicons name="close" size={24} color={C.muted}/></Pressable></View>
          <View style={s.row}>{emojiGroups.map(([label],i)=><Pressable key={label} style={[s.chip,i===group&&s.on]} accessibilityRole="tab" accessibilityState={{selected:i===group}} onPress={()=>setGroup(i)}><Text style={{color:C.ink,fontSize:12,fontWeight:'700'}}>{label}</Text></Pressable>)}</View>
          <ScrollView style={{maxHeight:260}} contentContainerStyle={s.row} keyboardShouldPersistTaps="handled">{emojiGroups[group][1].map(e=><Pressable key={e} disabled={busy} style={[s.emoji,post.reactions?.some(r=>r.emoji===e&&r.reacted)&&s.on]} onPress={()=>void choose(e)} accessibilityRole="button" accessibilityLabel={e}><Text style={{fontSize:27}}>{e}</Text></Pressable>)}</ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}
const s=StyleSheet.create({row:{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'},chip:{borderRadius:18,padding:7,borderWidth:1,borderColor:C.line,backgroundColor:'#fff',flexDirection:'row',gap:4,alignItems:'center'},on:{borderColor:C.blue,backgroundColor:C.paleBlue},text:{fontSize:14,color:C.ink},overlay:{flex:1,backgroundColor:'rgba(7,15,30,.55)',alignItems:'center',justifyContent:'center',padding:18},picker:{padding:14,borderWidth:1,borderColor:C.line,backgroundColor:'#fff',borderRadius:16,gap:10,width:'100%',maxWidth:420,maxHeight:'85%'},emoji:{width:42,height:42,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'transparent',borderRadius:9}});
