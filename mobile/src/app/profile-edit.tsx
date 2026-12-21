import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, ChoicePicker, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors, prefectures } from '@/constants/app';
import { profileApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { profileDraftFromStats, type ProfileDraft } from '@/lib/board-view';
import { ownIndustryLimit } from '@/lib/consultation-view';
import { hasIndustryControlCharacter, normalizeIndustryKeyword } from '@/lib/industry-keywords';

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
  const [industryInput, setIndustryInput] = useState({ industries: '', notifyIndustries: '' });
  const [industryError, setIndustryError] = useState({ industries: '', notifyIndustries: '' });
  const [busy, setBusy] = useState(false);
  if (!form && incoming) setForm(incoming);
  const limit = (board.stats?.level ?? 1) >= 2 ? 10 : 6;

  function patch(partial: Partial<ProfileDraft>) { setForm((current) => current ? { ...current, ...partial } : current); }
  type IndustryField = 'industries' | 'notifyIndustries';
  function changeIndustryInput(key: IndustryField, value: string) {
    setIndustryInput((current) => ({ ...current, [key]: value }));
    setIndustryError((current) => ({ ...current, [key]: '' }));
  }
  function addIndustry(key: IndustryField, max: number, input = industryInput[key]) {
    if (!form || busy) return;
    const name = input.trim();
    const normalized = normalizeIndustryKeyword(name);
    const error = !normalized ? '業種名を入力してください。'
      : input.length > 40 || hasIndustryControlCharacter(input) ? '業種名は改行せず40文字以内で入力してください。'
      : form[key].some((value) => normalizeIndustryKeyword(value) === normalized) ? 'その業種は追加済みです。'
      : form[key].length >= max ? `業種は${max}個までです。登録済みの業種を削除してから追加してください。`
      : '';
    if (error) return setIndustryError((current) => ({ ...current, [key]: error }));
    patch({ [key]: [...form[key], name] });
    changeIndustryInput(key, '');
  }
  function removeIndustry(key: IndustryField, name: string) {
    if (!form || busy) return;
    patch({ [key]: form[key].filter((value) => value !== name) });
    setIndustryError((current) => ({ ...current, [key]: '' }));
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
    if (Object.values(industryInput).some((value) => value.trim())) {
      return Alert.alert('入力した業種がまだ追加されていません', '「追加する」を押してから保存してください。');
    }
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
  return (
    <Screen>
      <BackBar title="プロフィール設定" />
      <Text style={styles.lead}>ここで登録した内容が、案件やオファーのときに相手に見えます。</Text>
      <Pressable
        style={styles.photo}
        onPress={pickAvatar}
        accessibilityRole="button"
        accessibilityLabel={avatar || form.avatarUrl ? 'プロフィール写真を変更' : 'プロフィール写真を追加'}
      >
        {({ pressed }) => <>
          {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" alt="" /> : form.avatarUrl ? <RemoteImage path={form.avatarUrl} style={styles.avatar} alt="" /> : null}
          <View pointerEvents="none" style={[styles.photoOverlay, pressed && styles.photoPressed]}>
            <Ionicons name="add" size={32} color="#fff" accessible={false} />
          </View>
        </>}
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
      <IndustryEntries label="自分の業種" value={industryInput.industries} error={industryError.industries}
        selected={form.industries} placeholder="例：内装工事" disabled={busy}
        onChange={(value) => changeIndustryInput('industries', value)} onAdd={() => addIndustry('industries', ownIndustryLimit)}
        onRemove={(value) => removeIndustry('industries', value)} />
      <Text style={styles.hint}>{ownIndustryLimit}個まで。1件ずつ入力し、追加したらプロフィールを保存してください。</Text>
      <IndustryEntries label="おすすめ業種" value={industryInput.notifyIndustries} error={industryError.notifyIndustries}
        selected={form.notifyIndustries} placeholder="例：写真撮影" disabled={busy}
        onChange={(value) => changeIndustryInput('notifyIndustries', value)} onAdd={(value) => addIndustry('notifyIndustries', limit, value)}
        submitFromKeyboard
        onRemove={(value) => removeIndustry('notifyIndustries', value)} />
      <Text style={styles.hint}>{limit}個まで。決定キーで追加できます。追加した業種を反映するには、プロフィールを保存してください。</Text>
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

function IndustryEntries({ label, value, error, selected, placeholder, disabled, onChange, onAdd, onRemove, submitFromKeyboard = false }: {
  label: string; value: string; error: string; selected: string[]; placeholder: string; disabled: boolean;
  onChange: (value: string) => void; onAdd: (value?: string) => void; onRemove: (value: string) => void;
  submitFromKeyboard?: boolean;
}) {
  return <View style={styles.industryEntries}>
    <TextField label={label} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder}
      {...(submitFromKeyboard && {
        editable: !disabled,
        returnKeyType: 'done',
        submitBehavior: 'submit',
        // React Native Web uses blurOnSubmit instead of submitBehavior. Its
        // submit event already excludes Enter during IME composition.
        blurOnSubmit: false,
        onSubmitEditing: (event) => { if (!disabled) onAdd(event.nativeEvent.text); },
      })}
    />
    <Pressable style={styles.textAction} accessibilityRole="button" accessibilityLabel={`${label}に追加する`} onPress={() => onAdd()} disabled={disabled}>
      <Text style={styles.actionLabel}>追加する</Text>
    </Pressable>
    {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
    {selected.length > 0 && <View style={styles.tags}>{selected.map((name) =>
      <Pressable key={name} style={styles.tag} accessibilityRole="button" accessibilityLabel={`${label}から${name}を削除`} onPress={() => onRemove(name)} disabled={disabled}>
        <Text style={styles.tagText}>{name} ×</Text>
      </Pressable>)}</View>}
  </View>;
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  photo: { width: 72, height: 72, alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 36, backgroundColor: '#E9F0FB' },
  avatar: { width: '100%', height: '100%' },
  photoOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.48)' },
  photoPressed: { backgroundColor: 'rgba(0, 0, 0, 0.62)' },
  textAction: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  actionLabel: { color: AppColors.blueDark, fontSize: 15, fontWeight: '800' },
  error: { color: '#A22525', fontSize: 14, lineHeight: 20 },
  hint: { color: AppColors.muted, fontSize: 12, lineHeight: 18 },
  industryEntries: { gap: 5 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { maxWidth: '100%', minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 16, backgroundColor: AppColors.paleBlue },
  tagText: { color: AppColors.blueDark, fontSize: 13, fontWeight: '700' },
});
