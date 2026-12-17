import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import { BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { mailApi } from '@/lib/api';

const rows = [
  ['newsletter', 'お知らせ・メルマガ'],
  ['message', 'メッセージ'],
  ['request', '案件'],
  ['offer', 'オファー'],
] as const;

type Prefs = { newsletter: boolean; message: boolean; request: boolean; offer: boolean };

export default function MailScreen() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { mailApi.load().then(setPrefs).catch((error) => Alert.alert('読み込めませんでした', error instanceof Error ? error.message : '')); }, []);
  async function save() {
    if (!prefs) return;
    setBusy(true);
    try { setPrefs(await mailApi.save(prefs)); Alert.alert('保存しました', 'メールの受け取り方を更新しました。'); }
    catch (error) { Alert.alert('保存できませんでした', error instanceof Error ? error.message : ''); }
    finally { setBusy(false); }
  }
  return (
    <Screen>
      <BackBar title="メール配信設定" />
      <Text style={styles.lead}>お知らせ、メッセージ、案件、オファーのメールを選べます。</Text>
      {prefs && rows.map(([key, label]) => (
        <View key={key} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Switch value={prefs[key]} onValueChange={(value) => setPrefs({ ...prefs, [key]: value })} />
        </View>
      ))}
      <PrimaryButton label={busy ? '保存しています…' : '保存する'} onPress={save} disabled={busy || !prefs} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: AppColors.line },
  label: { color: AppColors.ink, fontSize: 16, fontWeight: '700' },
});
