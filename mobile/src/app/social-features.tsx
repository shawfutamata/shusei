import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Avatar, BackBar, Screen, EmptyState, PrimaryButton } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors as C } from '@/constants/app';
import { FeatureCard } from '@/components/social-features';
import { SocialCard } from '@/components/social-feed';
import { articleLine,articleParts,articleRequestId,bodyLines,imageAtLine,safeArticleUrl,type FeatureBodyImage } from '@/lib/feature-article';
import { socialApi, type SocialFeature, type SocialPost, type FeaturedMember } from '@/lib/social';

export default function FeaturesScreen(){
  const {id}=useLocalSearchParams<{id?:string}>();
  const {width}=useWindowDimensions();
  const [features,setFeatures]=useState<SocialFeature[]>([]);
  const [feature,setFeature]=useState<SocialFeature|null>(null);
  const [members,setMembers]=useState<FeaturedMember[]>([]);const [savedOnly,setSavedOnly]=useState(false);const [saving,setSaving]=useState(false);
  const [posts,setPosts]=useState<SocialPost[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{setLoading(true);setError('');try{if(id){const r=await socialApi.feature(id);setFeature(r.feature);setPosts(r.posts);setMembers(r.members??[]);}else{const r=await socialApi.features();setFeatures(r.features);}}catch(e){setError(e instanceof Error?e.message:'読み込めませんでした。');}finally{setLoading(false);}},[id]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  async function save(){if(!feature||saving)return;setSaving(true);try{const r=await socialApi.saveFeature(feature.id,!feature.saved);setFeature(v=>v?{...v,saved:r.saved}:v)}catch{Alert.alert('特集を保存できませんでした。')}finally{setSaving(false)}}
  async function share(){if(!feature)return;try{await Share.share({message:'TASUKI特集（会員限定） https://tasuki.club/?feature='+encodeURIComponent(feature.id)})}catch{Alert.alert('共有できませんでした。')}}
  return <Screen><BackBar title={id?'':'TASUKI特集'}/>
    {loading?<Text>読み込んでいます…</Text>:error?<EmptyState title="特集を読み込めませんでした" text={error} action={<PrimaryButton label="再試行" onPress={()=>void load()}/>}/>:id?<>{feature&&<View style={s.article}>{feature.imageUrl?<RemoteImage path={feature.imageUrl} style={s.hero} alt=""/>:<View style={[s.hero,{backgroundColor:'#dcebf9',alignItems:'center',justifyContent:'center'}]}><Text style={s.title}>TASUKI 特集</Text></View>}<View style={s.meta}><Text style={s.badge}>{feature.category||'特集'}</Text>{feature.publishedAt&&<Text style={s.muted}>{new Date(feature.publishedAt).toLocaleDateString('ja-JP')}</Text>}</View><Text style={s.title}>{feature.title}</Text>{!!feature.subtitle&&<Text style={s.body}>{feature.subtitle}</Text>}<ArticleBody feature={feature}/><View style={[s.actions,{justifyContent:'flex-end',gap:4}]}><Pressable accessibilityRole="button" accessibilityLabel={feature.saved?'保存済み':'保存'} accessibilityState={{selected:feature.saved,disabled:saving}} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}} disabled={saving} onPress={()=>void save()}><Ionicons name={feature.saved?'bookmark':'bookmark-outline'} color={C.blueDark} size={23}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel="特集を共有" style={{width:44,height:44,alignItems:'center',justifyContent:'center'}} onPress={()=>void share()}><Ionicons name="share-outline" color={C.blueDark} size={23}/></Pressable></View>{members.length>0&&<><Text style={s.section}>紹介する会員</Text>{members.map(m=><Pressable key={m.id} style={s.member} onPress={()=>router.push({pathname:'/member/[id]',params:{id:m.id}})}><Avatar path={m.avatarUrl} name={m.name} size={60}/><View style={{flex:1,gap:3}}><Text style={s.bold}>{m.company||m.name}</Text><Text style={s.muted}>{m.name}</Text><Text style={s.muted} numberOfLines={3}>{m.summary}</Text></View><Text style={s.link}>›</Text></Pressable>)}</>}</View>}{posts.length>0&&<Text style={s.section}>関連するブログ</Text>}{posts.map(p=><SocialCard key={p.id} post={p} onChange={load}/>)}{!posts.length&&<EmptyState title="掲載中の記事はありません" text="公開された記事がここに表示されます。"/>}</>:<><View style={s.actions}><Pressable style={s.button} onPress={()=>setSavedOnly(false)}><Text style={s.link}>すべて</Text></Pressable><Pressable style={s.button} onPress={()=>setSavedOnly(true)}><Text style={s.link}>保存した特集</Text></Pressable></View>{features.filter(f=>!savedOnly||f.saved).map(f=><FeatureCard key={f.id} feature={f} width={Math.min(width-32,420)} list/>)}{!features.some(f=>!savedOnly||f.saved)&&<EmptyState title="掲載中の特集はありません" text="新しい特集をお待ちください。" action={<PrimaryButton label="フィードを見る" onPress={()=>router.navigate('/(tabs)/feed')}/>}/>}</>}
  </Screen>;
}

function ExternalArticleImage({image,onSource}:{image:FeatureBodyImage;onSource:(url:string)=>void}){
 const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 const source=safeArticleUrl(image.sourceUrl);
 return <View style={{gap:5,marginVertical:8}}>{!!image.imageUrl&&!failed&&<RemoteImage path={image.imageUrl} cachePolicy="none" contentFit="contain" style={{width:'100%',aspectRatio:1.35,backgroundColor:'#f1f4f8',borderRadius:8}} alt={image.caption||'特集記事の画像'} onLoad={()=>setLoaded(true)} onError={()=>{setLoaded(false);setFailed(true)}}/>}{(!image.imageUrl||!loaded)&&!!source&&<Text style={s.link} onPress={()=>onSource(source)}>出典を見る ↗</Text>}</View>
}
function ArticleBody({feature}:{feature:SocialFeature}){
 const lines=bodyLines(feature.body);
 function link(value:string){const id=articleRequestId(value);if(id){router.push({pathname:'/request/[id]',params:{id}});return;}const url=safeArticleUrl(value);if(url)void Linking.openURL(url).catch(()=>Alert.alert('リンクを開けませんでした。'))}
 function images(line:number){return (feature.bodyImages??[]).filter(i=>imageAtLine(i,line,lines.length)) .map(i=>i.kind==='external'?<ExternalArticleImage key={i.id+'|'+i.imageUrl} image={i} onSource={link}/>:<View key={i.id} style={{gap:5,marginVertical:8}}><RemoteImage path={i.imageUrl} cachePolicy="none" contentFit="contain" style={{width:'100%',aspectRatio:1.35,backgroundColor:'#f1f4f8',borderRadius:8}} alt={i.caption||'特集記事の画像'}/>{!!i.caption&&<Text style={s.muted}>{i.caption}</Text>}{!!i.requestId&&<Text style={s.link} onPress={()=>router.push({pathname:'/request/[id]',params:{id:i.requestId!}})}>元の案件を見る ›</Text>}{!!safeArticleUrl(i.sourceUrl)&&<Text style={s.link} onPress={()=>link(i.sourceUrl)}>出典を見る ↗</Text>}</View>)}
 return <View style={{gap:7,width:'100%'}}>{images(0)}{lines.map((raw,index)=>{const line=articleLine(raw);return <Fragment key={index}>{line.kind==='heading'?<Text style={s.section}>{line.text}</Text>:line.kind==='paragraph'?<Text style={s.body}>{articleParts(line.text).map((part,n)=>part.url?<Text key={n} style={{color:C.blue,textDecorationLine:'underline'}} onPress={()=>link(part.url!)}>{part.text}</Text>:<Text key={n}>{part.text}</Text>)}</Text>:<View style={{height:4}}/>}{images(index+1)}</Fragment>})}</View>
}
const s=StyleSheet.create({article:{gap:9,backgroundColor:'#fff',paddingHorizontal:12,paddingBottom:14,borderRadius:12},hero:{width:'100%',aspectRatio:2,borderRadius:10},meta:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},badge:{backgroundColor:'#ec6624',color:'#fff',fontSize:12,fontWeight:'900',paddingHorizontal:8,paddingVertical:4,borderRadius:7},muted:{fontSize:12,color:C.muted},title:{fontSize:23,fontWeight:'900',color:C.ink},body:{fontSize:14,color:C.ink,lineHeight:22},actions:{flexDirection:'row',justifyContent:'flex-end',gap:8},button:{borderRadius:20,borderWidth:1,borderColor:'#a2c5ef',paddingHorizontal:16,paddingVertical:8,backgroundColor:'#fff'},link:{color:C.blue,fontWeight:'900',fontSize:13},section:{fontSize:18,fontWeight:'900',color:C.ink,borderLeftWidth:4,borderColor:C.blue,paddingLeft:8,marginTop:9},member:{flexDirection:'row',alignItems:'center',gap:9,borderWidth:1,borderColor:C.line,borderRadius:10,padding:9},bold:{fontSize:14,fontWeight:'900',color:C.ink}});
