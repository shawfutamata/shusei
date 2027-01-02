import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PageHeading, Screen } from '@/components/chrome';
import { SocialList } from '@/components/social-feed';
import { AppColors as C } from '@/constants/app';

export default function FeedScreen() {
  const { mode, focus } = useLocalSearchParams<{ mode?: string; focus?: string }>();
  return <FeedContent key={mode === 'search' ? 'search:'+String(focus||'') : 'feed'} initialPanel={mode === 'search' ? 'search' : 'all'} />;
}
function FeedContent({initialPanel}:{initialPanel:'all'|'search'}) {
  const [panel, setPanel] = useState<'all' | 'following' | 'popular' | 'search'>(initialPanel);
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  return <Screen floatingAction header>
    <PageHeading title="フィード" eyebrow="会員の活動・ブログ" action={<Pressable style={s.post} onPress={() => router.push('/social-edit')}><Text style={s.postText}>＋ ブログを書く</Text></Pressable>} />
    <View style={s.row}>
      {([['all','新着'],['following','フォロー中'],['popular','人気'],['search','検索']] as const).map(([key,label]) => <Pressable key={key} style={[s.tab,panel === key && s.on]} onPress={() => setPanel(key)} accessibilityRole="tab" accessibilityState={{ selected: panel === key }}><Text style={[s.label,panel === key && { color: C.blue }]}>{label}</Text></Pressable>)}
    </View>
    {panel === 'search' && <View style={s.row}><TextInput accessibilityLabel="ブログ検索" style={s.input} placeholder="会社名・記事・キーワード" value={input} maxLength={100} onChangeText={setInput} returnKeyType="search" onSubmitEditing={() => setQ(input.trim())} /><Pressable onPress={() => setQ(input.trim())} style={s.search}><Text style={{ color: '#fff', fontWeight: '700' }}>検索</Text></Pressable></View>}
    <SocialList scope={panel === 'following' || panel === 'popular' ? panel : 'all'} q={panel === 'search' ? q : ''} />
  </Screen>;
}
const s = StyleSheet.create({ row:{ flexDirection:'row',alignItems:'center',gap:8 }, tab:{ flex:1, alignItems:'center', paddingVertical:12, borderBottomWidth:2,borderColor:'transparent' },on:{ borderColor:C.blue },label:{color:C.muted,fontWeight:'800'}, post:{backgroundColor:C.accentSoft,padding:10,borderRadius:10},postText:{color:C.accentInk,fontWeight:'800',fontSize:12},input:{flex:1, minWidth:0, backgroundColor:'#fff',borderColor:C.line,borderWidth:1,borderRadius:10,padding:12,color:C.ink},search:{padding:12,borderRadius:10,backgroundColor:C.blue}});
