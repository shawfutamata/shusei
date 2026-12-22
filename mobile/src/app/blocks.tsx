import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, EmptyState, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { safetyApi } from '@/lib/api';

export default function BlocksScreen() {
  const [members, setMembers] = useState<{ id: string; displayName: string; company: string }[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void safetyApi.blocks().then((result) => { if (alive) { setMembers(result.members); setError(''); } })
      .catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : '一覧を読めませんでした。'); });
    return () => { alive = false; };
  }, []);
  return (
    <Screen>
      <BackBar title="ブロックした会員" />
      <Text style={styles.lead}>ブロックした方の案件とメッセージは表示されません。解除すると、また表示されます。</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {members === null ? <Text style={styles.lead}>読み込んでいます…</Text> : !members.length ? <EmptyState title="ブロックしている会員はいません" text="会員のプロフィールからブロックできます。" /> : members.map((member) => (
        <View key={member.id} style={styles.row}>
          <View style={{ flex: 1 }}><Text style={styles.name}>{member.displayName}</Text><Text style={styles.meta}>{member.company || '会社名なし'}</Text></View>
          <Pressable onPress={() => Alert.alert('ブロックを解除しますか？', `${member.displayName}さんの案件とメッセージが、また表示されます。`, [
            { text: 'キャンセル', style: 'cancel' },
            { text: '解除する', onPress: () => { void safetyApi.unblock(member.id).then((result) => setMembers(result.members)).catch((cause) => setError(cause instanceof Error ? cause.message : '解除できませんでした。')); } },
          ])}><Text style={styles.link}>解除する</Text></Pressable>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 15, lineHeight: 23 },
  error: { color: '#9B3B2F', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: AppColors.line },
  name: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  meta: { color: AppColors.muted, fontSize: 13 },
  link: { color: AppColors.blue, fontWeight: '800' },
});
