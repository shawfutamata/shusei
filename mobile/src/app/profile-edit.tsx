import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, ChoicePicker, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { MobileIndustryPicker } from '@/components/mobile-industry-picker';
import { RemoteImage } from '@/components/remote-image';
import { AppColors, prefectures } from '@/constants/app';
import { industryCatalog } from '@/constants/industries';
import { profileApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { profileDraftFromStats, type ProfileDraft } from '@/lib/board-view';
import { customIndustryInput, ownIndustryLimit, toggleIndustry } from '@/lib/consultation-view';

const revenues = [
  ['', '選択しない'],
  ['revenue_10_30', '1,000万〜3,000万円'],
  ['revenue_30_70', '3,000万〜7,000万円'],
  ['revenue_70_100', '7,000万円〜1億円'],
  ['revenue_100_plus', '1億円以上'],
] as const;

export default function ProfileEditScreen() {
  const board = useBoard();
  const incoming = board.stats ? profileDraftFromStats(board.stats) : null;
  const [form, setForm] = useState<ProfileDraft | null>(incoming);
  const [avatar, setAvatar] = useState('');
  const [customIndustry, setCustomIndustry] = useState('');
  const [customIndustryError, setCustomIndustryError] = useState('');
  const [notifyGroup, setNotifyGroup] = useState<string>(industryCatalog[0].name);
  const [busy, setBusy] = useState(false);
  if (!form && incoming) setForm(incoming);
  const limit = (board.stats?.level ?? 1) >= 2 ? 10 : 6;

  function patch(partial: Partial<ProfileDraft>) { setForm((current) => current ? { ...current, ...partial } : current); }
  function toggle(key: 'industries' | 'notifyIndustries', value: string, max: number) {
    setForm((current) => current ? { ...current, [key]: toggleIndustry(current[key], value, max) } : current);
    if (key === 'industries') setCustomIndustryError('');
  }
  function addCustomIndustry() {
    if (!form) return;
    const result = customIndustryInput(customIndustry, form.industries);
    if (!result.ok) return setCustomIndustryError(result.error);
    toggle('industries', result.value, ownIndustryLimit);
    setCustomIndustry('');
  }
  async function pickAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (result.canceled) return;
    const normalized = await ImageManipulator.manipulateAsync(result.assets[0].uri, [{ resize: { width: 1000, height: 1000 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
    setAvatar(normalized.uri);
  }
  async function save() {
    if (!form?.displayName.trim() || !form.company.trim()) return Alert.alert('入力を確認してください', 'お名前と会社名・屋号は必須です。屋号がない方は「フリーランス」と入れられます。');
    setBusy(true);
    try {
      const body = new FormData();
      body.append('displayName', form.displayName.trim());
      body.append('nameKana', form.nameKana.trim());
      body.append('company', form.company.trim());
      body.append('companyKana', form.companyKana.trim());
      body.append('venue', form.venue);
      body.append('positionTitle', form.positionTitle.trim());
      body.append('businessArea', form.businessArea);
      body.append('industries', JSON.stringify(form.industries));
      body.append('notifyIndustries', JSON.stringify(form.notifyIndustries));
      body.append('annualRevenueBand', form.annualRevenueBand);
      body.append('facebookUrl', form.facebookUrl.trim());
      body.append('companyPr', form.companyPr);
      if (avatar) body.append('avatar', { uri: avatar, name: 'profile.jpg', type: 'image/jpeg' } as unknown as Blob);
      await profileApi.save(body);
      await board.refresh();
      Alert.alert('保存しました', 'プロフィールを更新しました。', [{ text: 'OK', onPress: () => router.back() }]);
    } catch (error) {
      Alert.alert('保存できませんでした', error instanceof Error ? error.message : '入力を確認してください。');
    } finally { setBusy(false); }
  }
  if (!form) return <Screen><BackBar title="プロフィール設定" /><Text>読み込んでいます…</Text></Screen>;
  const notifyChildren = industryCatalog.find((item) => item.name === notifyGroup)?.children ?? [];
  return (
    <Screen>
      <BackBar title="プロフィール設定" />
      <Text style={styles.lead}>ここで登録した内容が、案件やオファーのときに相手に見えます。</Text>
      <Pressable style={styles.photo} onPress={pickAvatar}>
        {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} alt="" /> : form.avatarUrl ? <RemoteImage path={form.avatarUrl} style={styles.avatar} alt="" /> : <View style={styles.avatar}><Text style={styles.plus}>＋</Text></View>}
        <Text style={styles.link}>顔写真（任意）　写真なしでも利用できます</Text>
      </Pressable>
      <TextField label="お名前（必須）" value={form.displayName} onChangeText={(displayName) => patch({ displayName })} />
      <TextField label="お名前のふりがな（任意）" value={form.nameKana} onChangeText={(nameKana) => patch({ nameKana })} placeholder="すずき たすき" />
      <TextField label="会社名・屋号（必須）" value={form.company} onChangeText={(company) => patch({ company })} placeholder="株式会社〇〇／屋号" />
      <Pressable style={styles.textAction} accessibilityRole="button" onPress={() => patch({ company: 'フリーランス' })}>
        <Text style={styles.actionLabel}>屋号がない方は「フリーランス」と入れる</Text>
      </Pressable>
      <TextField label="役職（任意）" value={form.positionTitle} onChangeText={(positionTitle) => patch({ positionTitle })} placeholder="例：代表取締役" />
      <TextField label="会社名のふりがな（任意）" value={form.companyKana} onChangeText={(companyKana) => patch({ companyKana })} />
      <ChoicePicker label="活動エリア（任意）" value={form.businessArea} onChange={(businessArea) => patch({ businessArea })} options={[{ value: '', label: '選択しない' }, ...prefectures.map((name) => ({ value: name, label: name }))]} />
      <MobileIndustryPicker label="自分の業種" selected={form.industries} limit={ownIndustryLimit} onToggle={(value) => toggle('industries', value, ownIndustryLimit)} />
      <TextField label="業種を自由記入（40文字まで）" value={customIndustry} onChangeText={(value) => { setCustomIndustry(value); setCustomIndustryError(''); }} placeholder="例：楽器の修理" />
      <Pressable style={styles.textAction} accessibilityRole="button" onPress={addCustomIndustry}>
        <Text style={styles.actionLabel}>この業種を追加</Text>
      </Pressable>
      {!!customIndustryError && <Text accessibilityLiveRegion="polite" style={styles.error}>{customIndustryError}</Text>}
      <Text style={styles.hint}>自由記入も含めて6個まで。追加したらプロフィールを保存してください。</Text>
      <ChoicePicker label="おすすめ業種の分類" value={notifyGroup} onChange={setNotifyGroup} options={industryCatalog.map((item) => ({ value: item.name, label: item.name }))} />
      <TagList values={notifyChildren} selected={form.notifyIndustries} onPress={(value) => toggle('notifyIndustries', value, limit)} />
      <Text style={styles.hint}>おすすめに出したい業種は{limit}個まで。選んだ業種に合う案件と、その業種で活動している会員をホームに別々に表示します。</Text>
      <Pressable style={styles.textAction} accessibilityRole="link" onPress={() => router.push('/keywords')}>
        <Text style={styles.actionLabel}>おすすめキーワードを設定する</Text>
      </Pressable>
      <ChoicePicker label="会社の年商（任意）" value={form.annualRevenueBand} onChange={(annualRevenueBand) => patch({ annualRevenueBand })} options={revenues.map(([value, label]) => ({ value, label }))} />
      <TextField label="自社のPR（任意・400文字まで）" value={form.companyPr} onChangeText={(companyPr) => patch({ companyPr: companyPr.slice(0, 400) })} multiline placeholder="例：都内で店舗の内装工事を20年やっています。飲食店が得意で、図面から施工まで一貫してお引き受けできます。" />
      <Text style={styles.hint}>{form.companyPr.length} / 400</Text>
      <TextField label="Facebook（任意）" value={form.facebookUrl} onChangeText={(facebookUrl) => patch({ facebookUrl })} placeholder="https://www.facebook.com/your.name" />
      <PrimaryButton label={busy ? '保存中…' : 'プロフィールを保存する'} onPress={save} disabled={busy} />
    </Screen>
  );
}

function TagList({ values, selected, onPress }: { values: readonly string[]; selected: string[]; onPress: (value: string) => void }) {
  return <View style={styles.tags}>{values.map((value) => <Pressable key={value} style={[styles.tag, selected.includes(value) && styles.tagOn]} onPress={() => onPress(value)}><Text style={[styles.tagText, selected.includes(value) && styles.tagTextOn]}>{value}</Text></Pressable>)}</View>;
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  photo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 72, height: 72, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 36, backgroundColor: '#E9F0FB' },
  plus: { color: AppColors.blueDark, fontSize: 28 },
  link: { flex: 1, color: AppColors.blue, fontSize: 14, fontWeight: '700' },
  textAction: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  actionLabel: { color: AppColors.blueDark, fontSize: 15, fontWeight: '800' },
  error: { color: '#A22525', fontSize: 14, lineHeight: 20 },
  hint: { color: AppColors.muted, fontSize: 12, lineHeight: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 16, backgroundColor: '#fff' },
  tagOn: { borderColor: AppColors.blue, backgroundColor: AppColors.paleBlue },
  tagText: { color: '#5E6F86', fontSize: 12 },
  tagTextOn: { color: AppColors.blueDark, fontWeight: '800' },
});
