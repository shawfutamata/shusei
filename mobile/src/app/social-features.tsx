import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, useWindowDimensions } from 'react-native';
import { BackBar, Screen, EmptyState, PrimaryButton } from '@/components/chrome';
import { FeatureCard } from '@/components/social-features';
import { SocialCard } from '@/components/social-feed';
import { socialApi, type SocialFeature, type SocialPost } from '@/lib/social';

export default function FeaturesScreen(){
  const {id}=useLocalSearchParams<{id?:string}>();
  const {width}=useWindowDimensions();
  const [features,setFeatures]=useState<SocialFeature[]>([]);
  const [feature,setFeature]=useState<SocialFeature|null>(null);
  const [posts,setPosts]=useState<SocialPost[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{setLoading(true);setError('');try{if(id){const r=await socialApi.feature(id);setFeature(r.feature);setPosts(r.posts);}else{const r=await socialApi.features();setFeatures(r.features);}}catch(e){setError(e instanceof Error?e.message:'読み込めませんでした。');}finally{setLoading(false);}},[id]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  return <Screen><BackBar title={id?feature?.title||'特集':'TASUKI特集'}/>
    {loading?<Text>読み込んでいます…</Text>:error?<EmptyState title="特集を読み込めませんでした" text={error} action={<PrimaryButton label="再試行" onPress={()=>void load()}/>}/>:id?<><Text>{feature?.subtitle}</Text>{posts.map(p=><SocialCard key={p.id} post={p} onChange={load}/>)}{!posts.length&&<EmptyState title="掲載中の記事はありません" text="公開された記事がここに表示されます。"/>}</>:<>{features.map(f=><FeatureCard key={f.id} feature={f} width={Math.min(width-32,420)}/>)}{!features.length&&<EmptyState title="掲載中の特集はありません" text="新しい特集をお待ちください。" action={<PrimaryButton label="フィードを見る" onPress={()=>router.navigate('/(tabs)/feed')}/>}/>}</>}
  </Screen>;
}
