import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { RemoteImage } from '@/components/remote-image';
import { AppColors as C } from '@/constants/app';
import { socialApi, type SocialFeature } from '@/lib/social';

export function FeatureCard({ feature, width, list=false }: {feature:SocialFeature;width:number;list?:boolean}) {
  return <Pressable style={[s.card,{width,height:list?undefined:width*184/310},list&&{backgroundColor:'#fff',borderWidth:1,borderColor:C.line}]} accessibilityRole="button" accessibilityLabel={feature.title+' 特集を見る'} onPress={()=>router.push({pathname:'/social-features',params:{id:feature.id}})}>
    {feature.imageUrl?<RemoteImage path={feature.imageUrl} style={list?{width:'100%',aspectRatio:2}:StyleSheet.absoluteFill} cachePolicy="none" alt="" />:list?<View style={{width:'100%',aspectRatio:2,backgroundColor:'#dcebf9',alignItems:'center',justifyContent:'center'}}><Text style={{color:C.blue,fontWeight:'900',fontSize:21}}>TASUKI 特集</Text></View>:null}
    <View style={[s.caption,!list&&!!feature.imageUrl&&{backgroundColor:'rgba(19,35,63,.77)'}]}><Text style={[s.title,list&&{color:C.ink}]} numberOfLines={2}>{feature.title}</Text><Text style={[s.subtitle,list&&{color:C.muted}]} numberOfLines={2}>{feature.subtitle}</Text></View>
  </Pressable>;
}

export function FeatureCarousel({afterAd=false}:{afterAd?:boolean}){
  const {width}=useWindowDimensions();
  const card=Math.min(310, width-80);
  const [features,setFeatures]=useState<SocialFeature[]|null>(null);
  const [error,setError]=useState(false);
  const [index,setIndex]=useState(0);
  const [reduceMotion,setReduceMotion]=useState(true);
  const scroller=useRef<ScrollView>(null);
  const current=useRef(0);
  const initialized=useRef(false);
  const pauseUntil=useRef(0);
  const dragging=useRef(false);
  useEffect(()=>{
    let alive=true;
    AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(alive)setReduceMotion(value);}).catch(()=>undefined);
    const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);
    return ()=>{alive=false;listener.remove();};
  },[]);
  const count=features?.length??0;
  useFocusEffect(useCallback(()=>{
    if(reduceMotion||count<2)return;
    const timer=setInterval(()=>{
      if(AppState.currentState!=='active' || dragging.current || Date.now()<pauseUntil.current)return;
      const next=(current.current+1)%count;
      current.current=next;setIndex(next);
      scroller.current?.scrollTo({x:next*(card+10),animated:true});
    },5000);
    return ()=>clearInterval(timer);
  },[card,count,reduceMotion]));
  const pause=()=>{pauseUntil.current=Date.now()+5000;};
  const load=useCallback(()=>{setError(false);socialApi.features().then(r=>{setFeatures(r.features);const first=initialized.current?Math.min(current.current,Math.max(0,r.features.length-1)):r.features.length>=3?1:0;initialized.current=true;current.current=first;setIndex(first);}).catch(()=>setError(true));},[]);
  useFocusEffect(useCallback(()=>{load();},[load]));
  return <View style={{gap:11,marginTop:afterAd?14:0}}>
    <View style={s.head}><Text style={{color:C.ink,fontWeight:'900',fontSize:19}}>TASUKI特集</Text><Pressable onPress={()=>router.push('/social-features')}><Text style={{color:C.blue,fontWeight:'800'}}>すべて見る ›</Text></Pressable></View>
    {features?.length ? <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} style={{marginHorizontal:-16}} contentContainerStyle={{paddingHorizontal:(width-card)/2,gap:10}} contentOffset={{x:features.length>=3?card+10:0,y:0}} onTouchStart={pause} onTouchEnd={pause} onScrollBeginDrag={()=>{dragging.current=true;pause();}} onScrollEndDrag={()=>{dragging.current=false;pause();}} onMomentumScrollEnd={event=>{const next=Math.max(0,Math.min(features.length-1,Math.round(event.nativeEvent.contentOffset.x/(card+10))));current.current=next;setIndex(next);}} snapToInterval={card+10} decelerationRate="fast" disableIntervalMomentum>{features.map(feature=><FeatureCard key={feature.id} feature={feature} width={card}/>)}</ScrollView> : <Text style={{color:C.muted,fontSize:13}}>{error?'特集を読み込めませんでした。':features?'掲載中の特集はありません。':'特集を読み込んでいます…'}</Text>}
    {!!features&&features.length>1&&<View style={{flexDirection:'row',justifyContent:'center',gap:5}}>{features.map((item,i)=><View key={item.id} style={{width:i===index?16:6,height:6,borderRadius:6,backgroundColor:i===index?C.blue:C.line}}/>)}</View>}
    {error&&<Pressable onPress={load}><Text style={{color:C.blue,fontWeight:'800'}}>再試行</Text></Pressable>}
  </View>;
}
const s=StyleSheet.create({head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},card:{borderRadius:14,backgroundColor:C.ink,overflow:'hidden',justifyContent:'flex-end'},caption:{padding:12},title:{color:'#fff',fontWeight:'900',fontSize:19},subtitle:{color:'#fff',fontSize:12,marginTop:3}});
