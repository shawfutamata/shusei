import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useRef } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BackBar, Field, PrimaryButton, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors as C } from '@/constants/app';
import { socialApi } from '@/lib/social';

export default function SocialEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <SocialEditor key={id??'new'} id={id}/>;
}
function SocialEditor({id}:{id?:string}) {
  const [title,setTitle] = useState('');
  const [body,setBody] = useState('');
  const [visibility,setVisibility] = useState<'members'|'public'>('members');
  const [imageUrl,setImageUrl] = useState('');
  const [local,setLocal] = useState('');
  const [loading,setLoading] = useState(!!id);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const guard = useRef(false);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    socialApi.detail(id).then(({post}) => {
      if (!alive) return;
      if (!post.canEdit) { setError('この記事を編集する権限がありません。'); return; }
      setTitle(post.title); setBody(post.body); setVisibility(post.visibility); setImageUrl(post.imageUrl);
    }).catch(e => { if (alive) setError(e instanceof Error ? e.message : '読み込めませんでした。'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);
  const pick = async () => {
    if(guard.current)return;
    guard.current=true;setBusy(true);
    try {
      const chosen = await ImagePicker.launchImageLibraryAsync({ mediaTypes:['images'],quality:1 });
      if (chosen.canceled || !chosen.assets[0]) return;
      const normalized = await ImageManipulator.manipulateAsync(chosen.assets[0].uri,[{resize:{width:Math.min(1400,chosen.assets[0].width)}}],{compress:0.82,format:ImageManipulator.SaveFormat.JPEG});
      setLocal(normalized.uri);
    } catch(e) { Alert.alert('写真を選べませんでした', e instanceof Error ? e.message : ''); }
    finally {guard.current=false;setBusy(false);}
  };
  async function save(status: 'draft' | 'published') {
    if (guard.current || (status === 'published' && (!title.trim() || !body.trim()))) return;
    guard.current=true; setBusy(true);
    try {
      const uploaded = local ? (await socialApi.image(local)).url : imageUrl;
      if (local) { setImageUrl(uploaded); setLocal(''); }
      const result = await socialApi.save({ id, title: title.trim(), body: body.trim(), visibility, status, imageUrl: uploaded });
      router.replace(status === 'published' ? { pathname:'/social-detail',params:{id:result.post.id} } : '/posts');
    } catch(e) { Alert.alert('保存できませんでした',e instanceof Error ? e.message : ''); }
    finally { guard.current=false; setBusy(false); }
  }
  const publish = () => {
    if (visibility === 'public') Alert.alert('一般公開しますか？','記事のタイトル・本文・写真・投稿者名は会員以外にも表示され、SNSで共有できます。公開を取り下げても、SNS等に保存されたプレビューが残る場合があります。', [{text:'キャンセル',style:'cancel'},{text:'公開する',onPress:()=>void save('published')}]);
    else void save('published');
  };
  return <Screen><BackBar title={id?'ブログを編集':'ブログを書く'} />
    {loading || error ? <Text style={{color:C.muted}}>{error || '読み込んでいます…'}</Text> : <>
      <Field label="タイトル"><TextInput editable={!busy} accessibilityLabel="タイトル" style={s.input} value={title} onChangeText={setTitle} maxLength={120} placeholder="会社の活動・お知らせ" /></Field>
      <Field label="本文"><TextInput editable={!busy} accessibilityLabel="本文" style={[s.input,{minHeight:190,textAlignVertical:'top'}]} value={body} onChangeText={setBody} multiline maxLength={6000} placeholder="活動や取り組みを紹介しましょう" /></Field>
      <Field label="写真（任意）">{local ? <Image source={{uri:local}} alt="選択した記事添付写真" style={s.image} contentFit="contain" /> : imageUrl ? <RemoteImage path={imageUrl} alt="保存済み記事添付写真" style={s.image} contentFit="contain" cachePolicy="none" /> : null}
        <View style={s.row}><Pressable disabled={busy} onPress={()=>void pick()} style={s.option}><Text style={s.link}>写真を選ぶ</Text></Pressable>{(local || imageUrl) && <Pressable disabled={busy} onPress={()=>{setLocal('');setImageUrl('');}} style={s.option}><Text style={s.link}>写真を外す</Text></Pressable>}</View>
      </Field>
      <Field label="公開範囲"><View style={s.row}>{(['members','public'] as const).map(v=><Pressable disabled={busy} key={v} style={[s.option,{flex:1},visibility===v && s.selected]} accessibilityRole="radio" accessibilityState={{checked:visibility===v}} onPress={()=>setVisibility(v)}><Text style={s.link}>{v==='members'?'会員限定':'一般公開'}</Text></Pressable>)}</View><Text style={{fontSize:12,color:C.muted}}>{visibility==='members'?'会員のみ閲覧できます。外部共有はできません。':'会員以外にも公開され、外部SNSに共有できます。'}</Text></Field>
      <PrimaryButton label={busy?'保存中…':'公開する'} disabled={busy||!title.trim()||!body.trim()} onPress={publish} />
      <Pressable disabled={busy} onPress={()=>void save('draft')} style={s.option}><Text style={s.link}>下書きに保存</Text></Pressable>
    </>}
  </Screen>;
}
const s=StyleSheet.create({input:{backgroundColor:'#fff',borderWidth:1,borderColor:C.line,borderRadius:12,padding:13,color:C.ink,fontSize:16},row:{flexDirection:'row',gap:10},option:{backgroundColor:'#fff',borderColor:C.line,borderWidth:1,borderRadius:12,padding:13,alignItems:'center'},selected:{backgroundColor:C.paleBlue,borderColor:C.blue},link:{color:C.blueDark,fontWeight:'800'},image:{height:180,borderRadius:10,backgroundColor:C.paper}});
