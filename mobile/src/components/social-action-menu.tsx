import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppColors as C } from '@/constants/app';
type Icon = React.ComponentProps<typeof Ionicons>['name'];

export function SocialActionMenu({ bottom }: {bottom:number}) {
  const [open,setOpen]=useState(false);
  const items:{label:string;icon:Icon;color:string;go:()=>void}[]=[
    {label:'案件を投稿する', icon:'create-outline',color:C.accent,go:()=>router.push('/(tabs)/create')},
    {label:'ブログを書く',icon:'document-text-outline',color:C.accent,go:()=>router.push('/social-edit')},
    {label:'案件を探す',icon:'search-outline',color:C.blue,go:()=>router.push('/search')},
    {label:'ブログを探す',icon:'book-outline',color:C.blue,go:()=>router.navigate({pathname:'/(tabs)/feed',params:{mode:'search',focus:String(Date.now())}})},
    {label:'会員を探す',icon:'people-outline',color:C.blue,go:()=>router.push({pathname:'/search',params:{mode:'members'}})},
    {label:'下書き・投稿管理',icon:'folder-open-outline',color:C.muted,go:()=>router.push('/posts')},
  ];
  return <>
    <Pressable style={[s.circle,s.plus,{bottom}]} onPress={()=>setOpen(true)} accessibilityRole="button" accessibilityLabel="投稿・検索メニューを開く"><Ionicons name="add" size={34} color={C.accent}/></Pressable>
    <Modal transparent visible={open} animationType="fade" onRequestClose={()=>setOpen(false)}><View style={s.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={()=>setOpen(false)} accessibilityLabel="メニューを閉じる"/>
      <View style={[s.group,{bottom:bottom+70}]}>
        <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{gap:10,flexGrow:1,justifyContent:'flex-end'}}>
          {items.map(item=><Pressable key={item.label} style={s.row} onPress={()=>{setOpen(false);item.go();}} accessibilityRole="button" accessibilityLabel={item.label}><Text style={s.label}>{item.label}</Text><View style={s.circle}><Ionicons name={item.icon} color={item.color} size={30}/></View></Pressable>)}
        </ScrollView>
      </View>
      <Pressable style={[s.circle,s.plus,{bottom}]} onPress={()=>setOpen(false)} accessibilityRole="button" accessibilityLabel="閉じる"><Ionicons name="close" size={32} color={C.accent}/></Pressable>
    </View></Modal>
  </>;
}
const s=StyleSheet.create({circle:{width:60,height:60,borderRadius:30,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',borderColor:C.line,borderWidth:1},plus:{position:'absolute',right:17,zIndex:10,elevation:6,shadowColor:'#13233F',shadowOpacity:.2,shadowRadius:10,shadowOffset:{width:0,height:4},width:60,height:60,borderRadius:30},overlay:{flex:1,backgroundColor:'rgba(7,15,30,.76)'},group:{position:'absolute',right:17,top:40,justifyContent:'flex-end',maxWidth:'90%'},row:{flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:13},label:{color:'#fff',fontWeight:'800',fontSize:16,textAlign:'right',flexShrink:1}});
