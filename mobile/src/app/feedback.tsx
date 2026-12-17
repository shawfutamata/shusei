import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { BackBar, ChoicePicker, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { feedbackApi } from '@/lib/api';

export default function FeedbackScreen() {
  const [category, setCategory] = useState('feature');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!body.trim()) return Alert.alert('入力を確認してください', '内容を書いてください。');
    setBusy(true);
    try {
      await feedbackApi.send(category, body.trim());
      setBody('');
      Alert.alert('お送りいただきました', '運営が読みます。');
    } catch (error) {
      Alert.alert('送れませんでした', error instanceof Error ? error.message : '');
    } finally { setBusy(false); }
  }
  return (
    <Screen>
      <BackBar title="ご意見" />
      <Text style={styles.lead}>足りないところ、使いにくいところを教えてください。</Text>
      <ChoicePicker label="種類" value={category} onChange={setCategory} options={[{ value: 'feature', label: 'ほしい機能' }, { value: 'usability', label: '使いにくいところ' }, { value: 'bug', label: 'うまく動かない' }, { value: 'other', label: 'その他' }]} />
      <TextField label="内容" value={body} onChangeText={setBody} multiline placeholder="例：業種ごとの案件をまとめて見たい" />
      <PrimaryButton label={busy ? '送信しています…' : '送る'} onPress={send} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({ lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 } });
