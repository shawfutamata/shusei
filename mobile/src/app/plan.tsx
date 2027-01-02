import { StyleSheet, Text, View } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { useBoard } from '@/lib/board-store';
import { contractedMembershipLabel, membershipBenefits, membershipFeatures, membershipNotices } from '@/lib/membership-plan';
import { memberNoLabel } from '@/lib/board-view';

export default function PlanScreen() {
  const { stats } = useBoard();
  if(!stats) return <Screen><BackBar title="会員プラン・特典"/><Text style={styles.lead}>会員情報を確認しています…</Text></Screen>;
  const label=contractedMembershipLabel(stats);
  const features=membershipFeatures(stats);
  const notices=membershipNotices(stats);
  const limit=stats.requestLimit<0?'制限なし':`月${stats.requestLimit}件まで`;
  return (
    <Screen>
      <BackBar title="会員プラン・特典" />
      <View style={styles.box}>
        <Text style={styles.caption}>現在の契約（自分だけに表示）</Text>
        <Text style={styles.name}>{label}</Text>
        {notices.map(note=><Text key={note} style={styles.lead}>{note}</Text>)}
        <Text style={styles.lead}>今月の案件投稿 {stats.requestsThisMonth}件（{limit}）</Text>
        {stats.memberNo>0&&<Text style={styles.caption}>会員番号：{memberNoLabel(stats.memberNo)}</Text>}
      </View>
      <Text style={styles.section}>会員特典の比較</Text>
      <Text style={styles.lead}>掲示板の閲覧や案件の投稿、知り合いの紹介は、どの会員でも利用できます。</Text>
      <View style={styles.table}>
        <View style={styles.row}>
          <Text style={[styles.heading,styles.feature]}>機能</Text>
          <Text style={[styles.heading,styles.value]}>無料会員</Text>
          <Text style={[styles.heading,styles.value,styles.blue]}>有料会員</Text>
        </View>
        {membershipBenefits.map(item=><View key={item.key} style={styles.row}>
          <View style={styles.feature}>
            <Text style={styles.featureText}>{item.label}</Text>
            <Text style={[styles.now,features[item.kind]&&styles.available]}>{features[item.kind]?'現在：利用可能':item.free==='—'?'現在：対象外':`現在：${item.free}`}</Text>
          </View>
          <Text style={styles.value}>{item.free}</Text>
          <Text style={[styles.value,styles.blue]}>{item.paid}</Text>
        </View>)}
      </View>
    </Screen>
  );
}

const styles=StyleSheet.create({
  box:{backgroundColor:'#fff',borderRadius:16,padding:16,gap:8,borderWidth:1,borderColor:AppColors.line},
  name:{color:AppColors.ink,fontSize:27,fontWeight:'900'},
  section:{color:AppColors.ink,fontSize:19,fontWeight:'900',marginTop:6},
  caption:{color:AppColors.muted,fontWeight:'700',fontSize:12},
  lead:{color:'#4A5C76',fontSize:14,lineHeight:21},
  table:{backgroundColor:'#fff',borderRadius:14,borderColor:AppColors.line,borderWidth:1,overflow:'hidden',paddingHorizontal:10},
  row:{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,borderBottomWidth:1,borderBottomColor:AppColors.line},
  feature:{flex:1,minWidth:0,gap:3},featureText:{color:AppColors.ink,fontSize:13,fontWeight:'800'},
  heading:{color:AppColors.ink,fontSize:12,fontWeight:'900'},
  value:{width:'25%',textAlign:'center',color:'#4A5C76',fontSize:12,fontWeight:'700',flexShrink:0},blue:{color:AppColors.blueDark},
  now:{color:AppColors.muted,fontSize:10,lineHeight:14},available:{color:AppColors.blueDark},
});
