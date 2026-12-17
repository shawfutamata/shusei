import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { BackBar, ChoicePicker, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { industryCatalog } from '@/constants/industries';
import { keywordApi, surveyApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';

export default function KeywordsScreen() {
  const board = useBoard();
  const keywordText = `${board.keywords.collaboration.join('、')}\n${board.keywords.customer.join('、')}`;
  const [seenKeywords, setSeenKeywords] = useState(keywordText);
  const [collaboration, setCollaboration] = useState(board.keywords.collaboration.join('、'));
  const [customer, setCustomer] = useState(board.keywords.customer.join('、'));
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [industry, setIndustry] = useState<string>(industryCatalog[0].name);
  const [busy, setBusy] = useState(false);
  if (keywordText !== seenKeywords) {
    setSeenKeywords(keywordText);
    setCollaboration(board.keywords.collaboration.join('、'));
    setCustomer(board.keywords.customer.join('、'));
  }

  async function save() {
    setBusy(true);
    try {
      const saved = await keywordApi.save({ collaboration, customer });
      board.replaceKeywords(saved.keywords);
      Alert.alert('保存しました', 'おすすめの案件に反映されます。');
    } catch (error) {
      Alert.alert('保存できませんでした', error instanceof Error ? error.message : '通信を確認してください。');
    } finally { setBusy(false); }
  }

  async function consult() {
    if (title.trim().length < 5) return Alert.alert('入力を確認してください', '探している人・仕事を5文字以上で書いてください。');
    setBusy(true);
    try {
      await surveyApi.send({ title: title.trim(), industryTags: [industry], details: details.trim() });
      setTitle(''); setDetails('');
      Alert.alert('運営に送りました', '掲示板には公開されません。');
    } catch (error) {
      Alert.alert('送れませんでした', error instanceof Error ? error.message : '通信を確認してください。');
    } finally { setBusy(false); }
  }

  return (
    <Screen>
      <BackBar title="こんな人を探しています" />
      <Text style={styles.lead}>探す目的を選んで、関連する案件のキーワードを自由に登録できます。読点で区切ると、複数登録できます。</Text>
      <TextField label="協業する企業を探す" value={collaboration} onChangeText={setCollaboration} placeholder="例：内装、店舗デザイン" multiline />
      <TextField label="お客様を探す" value={customer} onChangeText={setCustomer} placeholder="例：福祉、採用" multiline />
      <PrimaryButton label={busy ? '保存しています…' : 'キーワードを保存する'} onPress={save} disabled={busy} />
      <Text style={styles.section}>運営に紹介を相談する</Text>
      <Text style={styles.lead}>回答は掲示板には公開されません。運営だけが確認します。</Text>
      <TextField label="どんな人・仕事を探していますか？" value={title} onChangeText={setTitle} placeholder="例：店舗のホームページを作れる方" />
      <ChoicePicker label="探している業種" value={industry} onChange={setIndustry} options={industryCatalog.map((group) => ({ value: group.name, label: group.name }))} />
      <TextField label="もう少し詳しく（任意）" value={details} onChangeText={setDetails} multiline />
      <PrimaryButton label="運営に相談する" onPress={consult} disabled={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  section: { marginTop: 8, color: '#13233F', fontSize: 18, fontWeight: '800' },
});
