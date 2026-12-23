import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChoicePicker, Field, PrimaryButton, TextField } from '@/components/chrome';
import { MobileIndustryPicker } from '@/components/mobile-industry-picker';
import { requestAreaOptions } from '@/constants/areas';
import { AppColors } from '@/constants/app';
import { budgetBands } from '@/constants/budget-options';
import { rankNames } from '@/constants/rank-perks';
import { boardApi, draftApi, requestApi } from '@/lib/api';
import { useAdSheet } from '@/lib/ad-sheet';
import { useBoard } from '@/lib/board-store';
import { mobileAdIntakeAllowed } from '@/lib/mobile-ad-intake';
import { canPostVideo, descriptionLimit, PHOTO_LIMIT_TOP, workIntentKeys, workIntentOptions, type WorkIntent } from '@/lib/board-view';
import { MAX_REQUEST_KEYWORD_LENGTH, MAX_REQUEST_KEYWORDS, hasIndustryControlCharacter, normalizeIndustryKeyword, parseRequestKeywords } from '@/lib/industry-keywords';

const postingRule = '皆さまが安心して利用できる場を守るため、宗教・ネットワークビジネスへの勧誘、外部コミュニティへの誘導、ほかの会員を不安・不快にさせる行為は禁止です。';

export type RequestDraft = {
  intent: WorkIntent;
  title: string;
  description: string;
  budgetBand: string;
  budgetLabel: string;
  area: string;
  industryTags: string[];
  keywords: string[];
  deadline: string;
  status: 'open' | 'closed';
};

const emptyDraft: RequestDraft = { intent: 'offer-work', title: '', description: '', budgetBand: '', budgetLabel: '', area: '', industryTags: [], keywords: [], deadline: '', status: 'open' };

export function RequestForm({ initial, requestId, draftId, photoLimit, level = 1, onDone }: { initial?: Partial<RequestDraft>; requestId?: string; draftId?: string; photoLimit: number; level?: number; onDone: () => void }) {
  const [draft, setDraft] = useState<RequestDraft>({ ...emptyDraft, ...initial, keywords: initial?.keywords ?? [] });
  const [keywordInput, setKeywordInput] = useState('');
  const [keywordError, setKeywordError] = useState('');
  const [savedDraftId, setSavedDraftId] = useState(draftId ?? '');
  const [detail, setDetail] = useState(Boolean(requestId));
  const [photos, setPhotos] = useState<{ thumb: string; full: string }[]>([]);
  const [video, setVideo] = useState('');
  const [postAsAd, setPostAsAd] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const textLimit = descriptionLimit(level);
  const videoOk = canPostVideo(level);
  const [busy, setBusy] = useState(false);
  const { openAdSheet } = useAdSheet();
  const { stats } = useBoard();
  const includeAd = !requestId && mobileAdIntakeAllowed(stats);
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

  function addKeywords(raw = keywordInput) {
    const incoming = parseRequestKeywords(raw);
    if (!raw.trim()) { setKeywordError('キーワードを入力してください。'); return draft.keywords; }
    if (!incoming.length) { setKeywordError(`キーワードは改行せず${MAX_REQUEST_KEYWORD_LENGTH}文字以内で入力してください。`); return draft.keywords; }
    let next = [...draft.keywords];
    for (const word of incoming) {
      if (next.some((item) => normalizeIndustryKeyword(item) === normalizeIndustryKeyword(word))) continue;
      if (next.length >= MAX_REQUEST_KEYWORDS) { setKeywordError(`キーワードは${MAX_REQUEST_KEYWORDS}個までです。`); patch({ keywords: next }); return next; }
      next = [...next, word];
    }
    patch({ keywords: next });
    setKeywordInput('');
    setKeywordError('');
    return next;
  }

  async function submit() {
    if (!draft.title.trim()) return Alert.alert('入力を確認してください', 'タイトルを入力してください。');
    const keywords = keywordInput.trim() ? addKeywords(keywordInput) : draft.keywords;
    if (keywordInput.trim() && (hasIndustryControlCharacter(keywordInput) || parseRequestKeywords(keywordInput).length === 0)) return;
    setBusy(true);
    try {
      const fields = { intent: draft.intent, title: draft.title.trim(), description: draft.description.trim(), budgetLabel: draft.budgetLabel.trim(), budgetBand: draft.budgetBand, area: draft.area, industryTags: draft.industryTags, keywords, deadline: draft.deadline.trim(), ...(requestId ? { status: draft.status } : {}) };
      if (photos.length || video) {
        const body = new FormData();
        Object.entries(fields).forEach(([key, value]) => body.append(key, Array.isArray(value) ? JSON.stringify(value) : value));
        photos.forEach((photo, index) => {
          body.append('imageThumb', { uri: photo.thumb, name: `thumb-${index}.jpg`, type: 'image/jpeg' } as unknown as Blob);
          body.append('imageFull', { uri: photo.full, name: `full-${index}.jpg`, type: 'image/jpeg' } as unknown as Blob);
        });
        if (video) body.append('video', { uri: video, name: 'clip.mp4', type: 'video/mp4' } as unknown as Blob);
        if (requestId) await requestApi.update(requestId, body); else await boardApi.create(body);
      } else if (requestId) await requestApi.update(requestId, fields);
      else await boardApi.create(fields);
      if (includeAd && postAsAd && mobileAdIntakeAllowed(stats)) {
        openAdSheet({ title: draft.title.trim(), description: draft.description.trim() });
        onDone();
        return;
      }
      if (savedDraftId) await draftApi.remove(savedDraftId).catch(() => undefined);
      Alert.alert(requestId ? '保存しました' : '投稿しました', requestId ? '案件を更新しました。' : '掲示板に掲載しました。');
      onDone();
    } catch (error) {
      Alert.alert('保存できませんでした', error instanceof Error ? error.message : '入力を確認してください。');
    } finally { setBusy(false); }
  }

  return (
    <View style={styles.form}>
      <Field label="投稿の種類">
        {workIntentKeys.map((key) => (
          <Pressable key={key} style={[styles.intent, draft.intent === key && styles.intentOn]} onPress={() => patch({ intent: key })}>
            <Text style={styles.intentTitle}>{workIntentOptions[key].formLabel}</Text>
            <Text style={styles.intentText}>{workIntentOptions[key].summary}</Text>
          </Pressable>
        ))}
      </Field>
      <TextField label="タイトル" value={draft.title} onChangeText={(title) => patch({ title })} placeholder="例：採用に強い動画制作会社" />
      <View style={styles.rule}><Text style={styles.intentTitle}>投稿ルール</Text><Text style={styles.hint}>{postingRule}</Text></View>
      <Pressable
        style={({ pressed }) => [styles.moreButton, detail && styles.moreButtonOpen, pressed && styles.moreButtonPressed]}
        onPress={() => setDetail((open) => !open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: detail }}
        accessibilityLabel={detail ? '詳しく書くを閉じる' : '詳しく書くを開く'}
      >
        <View style={styles.moreCopy}>
          <Text style={styles.moreTitle}>詳しく書く</Text>
          <Text style={styles.moreHint}>業種・予算・期限・写真　どれも任意です</Text>
        </View>
        <Text style={styles.moreAction}>{detail ? '閉じる' : '開く'}</Text>
      </Pressable>
      {detail && <>
        <TextField label={textLimit > 600 ? '詳しい内容（任意・上限なし）' : `詳しい内容（任意・${textLimit}文字まで）`} value={draft.description} onChangeText={(description) => patch({ description: description.slice(0, textLimit) })} placeholder="どんな課題があり、どんな人に声をかけてほしいか" multiline />
        <Text style={styles.hint}>{textLimit > 600 ? `${draft.description.length}文字（上限なし）` : `${draft.description.length} / ${textLimit}`}</Text>
        <MobileIndustryPicker label="関連する業種（任意・3個まで）" description="選ぶと、その業種の会員にお知らせが届きます。" selected={draft.industryTags} limit={3} onToggle={toggleIndustry} />
        <TextField label={`具体的なキーワード（任意・${MAX_REQUEST_KEYWORDS}個まで）`} value={keywordInput} onChangeText={(value) => { setKeywordInput(value); setKeywordError(''); }} placeholder="例：動画制作、採用支援" />
        <Text style={styles.hint}>よりマッチング精度を高めるために、具体的なキーワードをご記入ください。読点（、）やカンマで区切っても追加できます。</Text>
        <Pressable style={styles.add} onPress={() => addKeywords()}><Text style={styles.addText}>追加する</Text></Pressable>
        {!!keywordError && <Text style={styles.remove}>{keywordError}</Text>}
        {draft.keywords.length > 0 && <View style={styles.tags}>{draft.keywords.map((keyword) => <Pressable key={keyword} style={[styles.tag, styles.tagOn]} onPress={() => patch({ keywords: draft.keywords.filter((item) => item !== keyword) })}><Text style={[styles.tagText, styles.tagTextOn]}>{keyword} ×</Text></Pressable>)}</View>}
        <ChoicePicker label="予算（任意）" value={draft.budgetBand} onChange={(budgetBand) => patch({ budgetBand })} options={[{ value: '', label: '選ばない（応相談）' }, ...Object.entries(budgetBands).map(([value, label]) => ({ value, label }))]} />
        <TextField label="予算のくわしい書き方（任意）" value={draft.budgetLabel} onChangeText={(budgetLabel) => patch({ budgetLabel })} placeholder="例：月額20〜40万円" />
        <ChoicePicker label="希望エリア（任意）" value={draft.area} onChange={(area) => patch({ area })} options={[{ value: '', label: '指定しない' }, ...requestAreaOptions.map((area) => ({ value: area, label: area }))]} />
        <Field label="募集期限（任意・決めないと期限なし。過ぎても投稿は残ります）">
          <Pressable style={styles.add} onPress={() => setDateOpen(true)}><Text style={styles.addText}>{draft.deadline && draft.deadline !== '9999-12-31' ? draft.deadline : '期限なし'}</Text></Pressable>
        </Field>
        <DatePicker visible={dateOpen} value={draft.deadline} onClose={() => setDateOpen(false)} onPick={(deadline) => { patch({ deadline }); setDateOpen(false); }} />
        {!!requestId && <ChoicePicker label="募集状況" value={draft.status} onChange={(status) => patch({ status: status === 'closed' ? 'closed' : 'open' })} options={[{ value: 'open', label: '募集中' }, { value: 'closed', label: '募集を終了する' }]} />}
        <Field label="写真を付ける（任意）">
          <Text style={styles.hint}>{photoLimit > 1 ? `${rankNames[level - 1] ?? ''}は${photoLimit}枚まで付けられます` : '現場や商品の写真があると、一覧で見つけてもらいやすくなります。'}{'\n'}横長（3:2）を推奨します。</Text>
          <View style={styles.photos}>{photos.map((photo, index) => <View key={photo.full}><Image source={{ uri: photo.thumb }} style={styles.photo} alt="" /><Pressable onPress={() => setPhotos((current) => current.filter((_, at) => at !== index))}><Text style={styles.remove}>削除</Text></Pressable></View>)}{photos.length < photoLimit && <Pressable style={styles.add} onPress={addPhoto}><Text style={styles.addText}>{photos.length ? 'もう1枚' : '写真を選ぶ'}</Text></Pressable>}{Array.from({ length: Math.max(0, PHOTO_LIMIT_TOP - photoLimit) }, (_, index) => <View key={`locked-${index}`} style={styles.locked}><Text style={styles.addText}>＋</Text><Text style={styles.hint}>{rankNames[2]}から</Text></View>)}</View>
        </Field>
        <Field label="動画を付ける（任意）">
          {videoOk ? (
            video ? <View><Text style={styles.hint}>動画を選びました</Text><Pressable onPress={() => setVideo('')}><Text style={styles.remove}>動画を外す</Text></Pressable></View>
              : <Pressable style={styles.add} onPress={async () => { const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] }); if (!picked.canceled && picked.assets[0]) setVideo(picked.assets[0].uri); }}><Text style={styles.addText}>動画を選ぶ</Text></Pressable>
          ) : <View style={styles.locked}><Text style={styles.addText}>＋</Text><Text style={styles.hint}>{rankNames[2]}から</Text></View>}
        </Field>
        {includeAd && <Field label="広告としても出しますか">
          <Text style={styles.hint}>投稿のあとに、広告の掲載内容を設定できます。</Text>
          <Pressable style={[styles.intent, !postAsAd && styles.intentOn]} onPress={() => setPostAsAd(false)}><Text style={styles.intentTitle}>投稿だけ</Text><Text style={styles.intentText}>関連業種の会員へお知らせします</Text></Pressable>
          <Pressable style={[styles.intent, postAsAd && styles.intentOn]} onPress={() => setPostAsAd(true)}><Text style={styles.intentTitle}>広告も出す</Text><Text style={styles.intentText}>投稿のあと、続けてお申し込みへ</Text></Pressable>
        </Field>}
      </>}
      {!requestId && <Pressable style={styles.add} disabled={busy} onPress={() => {
        setBusy(true);
        draftApi.save({ id: savedDraftId || undefined, kind: 'request', payload: { ...draft, keywords: keywordInput.trim() ? addKeywords(keywordInput) : draft.keywords, postAsAd } })
          .then((result) => { setSavedDraftId(result.draft.id); Alert.alert('下書きを保存しました', 'あとから「自分の投稿」で続きを書けます。'); })
          .catch((error) => Alert.alert('下書きを保存できませんでした', error instanceof Error ? error.message : ''))
          .finally(() => setBusy(false));
      }}><Text style={styles.addText}>{busy ? '保存しています…' : '下書き保存'}</Text></Pressable>}
      <PrimaryButton label={busy ? '保存しています…' : requestId ? '保存する' : includeAd && postAsAd ? '投稿して広告の設定へ' : '投稿する'} onPress={submit} disabled={busy} />
    </View>
  );
}

function DatePicker({ visible, value, onClose, onPick }: { visible: boolean; value: string; onClose: () => void; onPick: (value: string) => void }) {
  const base = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : new Date().toISOString().slice(0, 10);
  const [cursor, setCursor] = useState(base.slice(0, 7));
  const [year, month] = cursor.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [...Array(first).fill(''), ...Array.from({ length: count }, (_, index) => String(index + 1))];
  function shift(delta: number) {
    const date = new Date(Date.UTC(year, month - 1 + delta, 1));
    setCursor(date.toISOString().slice(0, 7));
  }
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modal}>
        <View style={styles.sheet}>
          <View style={styles.dayNav}><Pressable onPress={() => shift(-1)}><Text style={styles.more}>前</Text></Pressable><Text style={styles.intentTitle}>{year}年{month}月</Text><Pressable onPress={() => shift(1)}><Text style={styles.more}>次</Text></Pressable></View>
          <View style={styles.cal}>{cells.map((day, index) => {
            const date = day ? `${cursor}-${day.padStart(2, '0')}` : '';
            return <Pressable key={index} style={[styles.cell, date === value && styles.cellOn]} disabled={!day} onPress={() => onPick(date)}><Text>{day}</Text></Pressable>;
          })}</View>
          <Pressable onPress={onClose}><Text style={styles.more}>閉じる</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  intent: { padding: 12, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, backgroundColor: '#fff' },
  intentOn: { borderColor: AppColors.blue, backgroundColor: '#F4F8FF' },
  intentTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  intentText: { marginTop: 3, color: AppColors.muted, fontSize: 13 },
  more: { color: AppColors.blue, fontSize: 15, fontWeight: '800' },
  moreButton: { minHeight: 56, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, backgroundColor: '#1E3A5F' },
  moreButtonOpen: { backgroundColor: '#1A3354' },
  moreButtonPressed: { backgroundColor: '#142B45' },
  moreCopy: { flex: 1, minWidth: 0, gap: 2 },
  moreTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  moreHint: { color: '#D7E6F7', fontSize: 11, fontWeight: '700', lineHeight: 16 },
  moreAction: { flexShrink: 0, paddingHorizontal: 10, paddingVertical: 7, overflow: 'hidden', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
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
  remove: { color: '#B42318', fontSize: 12, fontWeight: '800' },
  locked: { width: 84, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#F3F5F8' },
  rule: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#FFF6F0' },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,28,48,0.45)' },
  sheet: { padding: 16, gap: 10, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: '#fff' },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cal: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', height: 40, alignItems: 'center', justifyContent: 'center' },
  cellOn: { borderRadius: 20, backgroundColor: '#FFE7DC' },
});
