import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChoicePicker, Field, PrimaryButton, TextField } from '@/components/chrome';
import { requestAreaOptions } from '@/constants/areas';
import { AppColors } from '@/constants/app';
import { budgetBands } from '@/constants/budget-options';
import { industryCatalog } from '@/constants/industries';
import { boardApi, requestApi } from '@/lib/api';
import { workIntentKeys, workIntentOptions, type WorkIntent } from '@/lib/board-view';

export type RequestDraft = {
  intent: WorkIntent;
  title: string;
  description: string;
  budgetBand: string;
  budgetLabel: string;
  area: string;
  industryTags: string[];
  deadline: string;
  status: 'open' | 'closed';
};

const emptyDraft: RequestDraft = { intent: 'offer-work', title: '', description: '', budgetBand: '', budgetLabel: '', area: '', industryTags: [], deadline: '', status: 'open' };

export function RequestForm({ initial, requestId, photoLimit, onDone }: { initial?: Partial<RequestDraft>; requestId?: string; photoLimit: number; onDone: () => void }) {
  const [draft, setDraft] = useState<RequestDraft>({ ...emptyDraft, ...initial });
  const [detail, setDetail] = useState(Boolean(requestId));
  const [photos, setPhotos] = useState<{ thumb: string; full: string }[]>([]);
  const [group, setGroup] = useState<string>(industryCatalog[0].name);
  const [busy, setBusy] = useState(false);
  function patch(partial: Partial<RequestDraft>) { setDraft((current) => ({ ...current, ...partial })); }

  async function addPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled) return;
    const uri = picked.assets[0]?.uri;
    if (!uri) return;
    const [thumb, full] = await Promise.all([
      ImageManipulator.manipulateAsync(uri, [{ resize: { width: 480 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }),
      ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1400 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG }),
    ]);
    setPhotos((current) => [...current, { thumb: thumb.uri, full: full.uri }].slice(0, photoLimit));
  }

  function toggleIndustry(value: string) {
    patch({ industryTags: draft.industryTags.includes(value) ? draft.industryTags.filter((item) => item !== value) : draft.industryTags.length >= 3 ? draft.industryTags : [...draft.industryTags, value] });
  }

  async function submit() {
    if (!draft.title.trim()) return Alert.alert('入力を確認してください', 'タイトルを入力してください。');
    setBusy(true);
    try {
      const fields = { intent: draft.intent, title: draft.title.trim(), description: draft.description.trim(), budgetLabel: draft.budgetLabel.trim(), budgetBand: draft.budgetBand, area: draft.area, industryTags: draft.industryTags, deadline: draft.deadline.trim(), ...(requestId ? { status: draft.status } : {}) };
      if (photos.length) {
        const body = new FormData();
        Object.entries(fields).forEach(([key, value]) => body.append(key, Array.isArray(value) ? JSON.stringify(value) : value));
        photos.forEach((photo, index) => {
          body.append('imageThumb', { uri: photo.thumb, name: `thumb-${index}.jpg`, type: 'image/jpeg' } as unknown as Blob);
          body.append('imageFull', { uri: photo.full, name: `full-${index}.jpg`, type: 'image/jpeg' } as unknown as Blob);
        });
        if (requestId) await requestApi.update(requestId, body); else await boardApi.create(body);
      } else if (requestId) await requestApi.update(requestId, fields);
      else await boardApi.create(fields);
      Alert.alert(requestId ? '保存しました' : '投稿しました', requestId ? '案件を更新しました。' : '掲示板に掲載しました。');
      onDone();
    } catch (error) {
      Alert.alert('保存できませんでした', error instanceof Error ? error.message : '入力を確認してください。');
    } finally { setBusy(false); }
  }

  const children = industryCatalog.find((item) => item.name === group)?.children ?? [];
  return (
    <View style={styles.form}>
      <Field label="投稿の種類">
        {workIntentKeys.map((key) => (
          <Pressable key={key} style={[styles.intent, draft.intent === key && styles.intentOn]} onPress={() => patch({ intent: key })}>
            <Text style={styles.intentTitle}>{workIntentOptions[key].label}</Text>
            <Text style={styles.intentText}>{workIntentOptions[key].summary}</Text>
          </Pressable>
        ))}
      </Field>
      <TextField label="タイトル" value={draft.title} onChangeText={(title) => patch({ title })} placeholder="例：採用に強い動画制作会社" />
      {!detail && <Pressable onPress={() => setDetail(true)}><Text style={styles.more}>詳しく書く（業種・予算・期限・写真は任意）</Text></Pressable>}
      {detail && <>
        <TextField label="詳しい内容（任意）" value={draft.description} onChangeText={(description) => patch({ description })} placeholder="どんな課題があり、どんな人に声をかけてほしいか" multiline />
        <ChoicePicker label="業種の分類" value={group} onChange={setGroup} options={industryCatalog.map((item) => ({ value: item.name, label: item.name }))} />
        <View style={styles.tags}>{children.map((child) => <Pressable key={child} style={[styles.tag, draft.industryTags.includes(child) && styles.tagOn]} onPress={() => toggleIndustry(child)}><Text style={[styles.tagText, draft.industryTags.includes(child) && styles.tagTextOn]}>{child}</Text></Pressable>)}</View>
        <Text style={styles.hint}>関連する業種は3個まで。選ぶと、その業種の会員にお知らせが届きます。</Text>
        <ChoicePicker label="予算（任意）" value={draft.budgetBand} onChange={(budgetBand) => patch({ budgetBand })} options={[{ value: '', label: '選ばない（応相談）' }, ...Object.entries(budgetBands).map(([value, label]) => ({ value, label }))]} />
        <TextField label="予算のくわしい書き方（任意）" value={draft.budgetLabel} onChangeText={(budgetLabel) => patch({ budgetLabel })} placeholder="例：月額20〜40万円" />
        <ChoicePicker label="希望エリア（任意）" value={draft.area} onChange={(area) => patch({ area })} options={[{ value: '', label: '指定しない' }, ...requestAreaOptions.map((area) => ({ value: area, label: area }))]} />
        <TextField label="募集期限（任意・空欄なら30日後）" value={draft.deadline} onChangeText={(deadline) => patch({ deadline })} placeholder="2026-12-31" />
        {!!requestId && <ChoicePicker label="募集状況" value={draft.status} onChange={(status) => patch({ status: status === 'closed' ? 'closed' : 'open' })} options={[{ value: 'open', label: '募集中' }, { value: 'closed', label: '募集を終了する' }]} />}
        <Field label={`写真を付ける（任意・${photoLimit}枚まで）`}>
          <View style={styles.photos}>{photos.map((photo) => <Image key={photo.full} source={{ uri: photo.thumb }} style={styles.photo} alt="" />)}{photos.length < photoLimit && <Pressable style={styles.add} onPress={addPhoto}><Text style={styles.addText}>写真を選ぶ</Text></Pressable>}</View>
          {!!requestId && <Text style={styles.hint}>写真を選び直すと、いま付いている写真は入れ替わります。</Text>}
        </Field>
      </>}
      <PrimaryButton label={busy ? '保存しています…' : requestId ? '保存する' : '投稿する'} onPress={submit} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  intent: { padding: 12, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, backgroundColor: '#fff' },
  intentOn: { borderColor: AppColors.blue, backgroundColor: '#F4F8FF' },
  intentTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  intentText: { marginTop: 3, color: AppColors.muted, fontSize: 13 },
  more: { color: AppColors.blue, fontSize: 15, fontWeight: '800' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 16, backgroundColor: '#fff' },
  tagOn: { borderColor: AppColors.blue, backgroundColor: AppColors.paleBlue },
  tagText: { color: '#5E6F86', fontSize: 12 },
  tagTextOn: { color: AppColors.blueDark, fontWeight: '800' },
  hint: { color: AppColors.muted, fontSize: 12, lineHeight: 18 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { width: 84, height: 56, borderRadius: 8 },
  add: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#C9D8EE', borderRadius: 10, backgroundColor: '#fff' },
  addText: { color: AppColors.blue, fontWeight: '800' },
});
