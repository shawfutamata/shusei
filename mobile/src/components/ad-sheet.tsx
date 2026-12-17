import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AdBannerView } from '@/components/cards';
import { AppColors } from '@/constants/app';
import { industryCatalog } from '@/constants/industries';
import { adHistoryApi, adOfferApi, type AdCalendarDay, type AdOfferInfo, type AdSlot } from '@/lib/api';
import { adTone, campaignUntilLabel, formatDay, formatRange, shiftDate } from '@/lib/board-view';

const MIN_DAYS = 2;

export function AdOfferSheet({ visible, onClose, campaign, campaignUntil, by, onChanged }: {
  visible: boolean; onClose: () => void; campaign: boolean; campaignUntil: string; by: string; onChanged: () => void;
}) {
  const [info, setInfo] = useState<AdOfferInfo | null>(null);
  const [error, setError] = useState('');
  const [flow, setFlow] = useState(false);
  const [step, setStep] = useState(0);
  const [placement, setPlacement] = useState('banner');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [image, setImage] = useState('');
  const [industry, setIndustry] = useState('');
  const [start, setStart] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<AdSlot | null>(null);
  const [report, setReport] = useState<AdSlot | null>(null);
  const [stats, setStats] = useState<{ views: number; clicks: number; days: { date: string; views: number; clicks: number }[] } | null>(null);

  function resetFlow() {
    setFlow(false); setStep(0); setPlacement('banner'); setTitle(''); setDescription(''); setLinkUrl(''); setImage(''); setIndustry(''); setStart(''); setDays(7);
  }

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    adOfferApi.info().then((next) => { if (alive) { setInfo(next); setError(''); } }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : '読み込めませんでした。'); });
    return () => { alive = false; };
  }, [visible]);

  const until = campaignUntilLabel(campaignUntil);
  const calendar = useMemo(() => info?.calendars[placement] ?? [], [info, placement]);
  const current = info?.placements.find((item) => item.key === placement) ?? info?.placements[0];
  const nextOpen = calendar.find((day) => day.remaining > 0);
  const end = start ? shiftDate(start, days - 1) : '';
  const periodOpen = useMemo(() => {
    if (!start) return false;
    return calendar.filter((day) => day.date >= start && day.date <= end).every((day) => day.remaining > 0) && calendar.some((day) => day.date === start);
  }, [calendar, end, start]);

  async function pickImage(setter: (uri: string) => void) {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const ready = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 1200 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
    setter(ready.uri);
  }

  async function submit() {
    if (!campaign) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('title', title.trim());
      body.append('description', description.trim());
      body.append('linkUrl', linkUrl.trim());
      body.append('startDate', start);
      body.append('days', String(days));
      body.append('placement', placement);
      body.append('industry', industry);
      body.append('useGift', '0');
      if (image) body.append('image', { uri: image, name: 'ad.jpg', type: 'image/jpeg' } as unknown as Blob);
      const result = await adOfferApi.checkout(body);
      if (result.url) {
        Alert.alert('アプリではお申し込みを完了できません', '無料期間が終わっているため、お支払いを伴う掲載はアプリでは受け付けていません。');
        return;
      }
      Alert.alert('申し込みました', result.message || '掲載を受け付けました。');
      resetFlow();
      setInfo(await adOfferApi.info());
      onChanged();
    } catch (cause) {
      Alert.alert('申し込めませんでした', cause instanceof Error ? cause.message : '入力を確認してください。');
    } finally { setBusy(false); }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('title', title.trim());
      body.append('description', description.trim());
      body.append('linkUrl', linkUrl.trim());
      if (image) body.append('image', { uri: image, name: 'ad.jpg', type: 'image/jpeg' } as unknown as Blob);
      await adOfferApi.update(editing.id, body);
      setEditing(null);
      setInfo(await adOfferApi.info());
      onChanged();
    } catch (cause) {
      Alert.alert('保存できませんでした', cause instanceof Error ? cause.message : '');
    } finally { setBusy(false); }
  }

  function withdraw(ad: AdSlot) {
    Alert.alert('掲載を取り下げますか', '取り下げると、その場で出なくなります。元に戻せず、残りの日数の返金はありません。', [
      { text: 'やめる', style: 'cancel' },
      { text: '取り下げる', style: 'destructive', onPress: () => {
        adHistoryApi.withdraw(ad.id).then(async () => { setInfo(await adOfferApi.info()); onChanged(); }).catch((cause) => Alert.alert('取り下げられませんでした', cause instanceof Error ? cause.message : ''));
      } },
    ]);
  }

  function openReport(ad: AdSlot) {
    setReport(ad);
    setStats(null);
    adOfferApi.stats(ad.id).then((result) => {
      const views = result.days.reduce((sum, day) => sum + day.views, 0);
      const clicks = result.days.reduce((sum, day) => sum + day.clicks, 0);
      setStats({ views, clicks, days: result.days });
    }).catch(() => setStats({ views: ad.viewCount, clicks: ad.clickCount, days: [] }));
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="閉じる" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title}>広告を出す</Text>
            <Pressable onPress={onClose} hitSlop={8}><Text style={styles.close}>×</Text></Pressable>
          </View>
          <Text style={styles.lead}>{campaign
            ? `${until}まで広告掲載料は完全無料。クレジットカードの登録も、お支払いも不要です。`
            : 'ご指定の期間だけ広告を掲載できます。'}</Text>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {campaign && <View style={styles.quote}><Text style={styles.quoteTitle}>掲載料 0円</Text><Text style={styles.quoteNote}>{until}まで、カード登録・支払い不要</Text></View>}
            {!info && !error ? <ActivityIndicator color={AppColors.blue} /> : null}
            {!!error && <Text style={styles.note}>{error}</Text>}
            {info && !flow && !editing && (
              nextOpen
                ? <Pressable style={styles.cta} onPress={() => { resetFlow(); setFlow(true); }}>
                    <View style={{ flex: 1 }}><Text style={styles.ctaTitle}>{campaign ? '無料で広告を申し込む' : '新規のお申し込み'}</Text><Text style={styles.ctaNote}>{campaign ? '4ステップで完了・掲載料0円' : '4ステップで完了します'}</Text></View>
                    <Text style={styles.ctaGo}>›</Text>
                  </Pressable>
                : <Text style={styles.note}>ただいま先の日程まで、{current?.name ?? 'この枠'}は埋まっています。</Text>
            )}
            {info && !flow && !editing && info.slots.map((ad) => {
              const state = adTone(ad);
              return (
                <View key={ad.id} style={styles.slot}>
                  <View style={styles.slotHead}><Text style={styles.slotRange}>{formatRange(ad.startDate, ad.endDate)}</Text><Text style={[styles.pill, state.tone === 'live' ? styles.pillLive : styles.pillDone]}>{state.label}</Text></View>
                  <AdBannerView title={ad.title} description={ad.description} imageUrl={ad.imageUrl} by={by} />
                  <Text style={styles.link} numberOfLines={1}>{ad.linkUrl ? ad.linkUrl.replace(/^https?:\/\//, '') : 'リンク先なし'}</Text>
                  <View style={styles.slotActions}>
                    {state.editable && <Pressable onPress={() => { setEditing(ad); setTitle(ad.title); setDescription(ad.description); setLinkUrl(ad.linkUrl); setImage(''); }}><Text style={styles.linkButton}>掲載内容を変更</Text></Pressable>}
                    {state.live && <Pressable onPress={() => withdraw(ad)}><Text style={styles.danger}>掲載を取り下げる</Text></Pressable>}
                  </View>
                  <Pressable onPress={() => openReport(ad)}><Text style={styles.linkButton}>{report?.id === ad.id ? 'レポートを閉じる' : '掲載レポートを見る'}</Text></Pressable>
                  {report?.id === ad.id && (stats
                    ? <Text style={styles.note}>{stats.views}人に表示され、{stats.clicks}回クリックされました。{stats.days.length ? `集計 ${stats.days.length}日分。` : ''}</Text>
                    : <Text style={styles.note}>読み込んでいます…</Text>)}
                </View>
              );
            })}
            {flow && info && (
              <View style={styles.flow}>
                <View style={styles.steps}>{['掲載枠', '掲載内容', '掲載期間', 'ご確認'].map((name, index) => (
                  <View key={name} style={styles.step}><Text style={[styles.stepNo, index === step && styles.stepNow, index < step && styles.stepDone]}>{index < step ? '✓' : index + 1}</Text><Text style={styles.stepName}>{name}</Text></View>
                ))}</View>
                {step === 0 && <>
                  <Text style={styles.stepTitle}>掲載枠</Text>
                  <Text style={styles.note}>どこに出すかをお選びください。</Text>
                  {info.placements.map((item) => {
                    const daysOf = info.calendars[item.key] ?? [];
                    const first = daysOf.find((day) => day.remaining > 0);
                    return (
                      <Pressable key={item.key} style={[styles.place, placement === item.key && styles.placeOn]} onPress={() => { setPlacement(item.key); setStart(''); }}>
                        <Text style={styles.placeTitle}>{item.name}　{item.slots}枠</Text>
                        <Text style={styles.note}>{item.where}</Text>
                        <Text style={styles.note}>{item.detail}</Text>
                        <Text style={styles.fit}>こんな人におすすめ　{item.fit}</Text>
                        <Text style={styles.remain}>{first ? `残り${first.remaining}枠（${formatDay(first.date)}から）` : 'ただいま満枠です'}</Text>
                      </Pressable>
                    );
                  })}
                  <View style={styles.nav}><Pressable onPress={resetFlow}><Text style={styles.linkButton}>キャンセル</Text></Pressable><Pressable style={styles.next} onPress={() => setStep(1)}><Text style={styles.nextText}>次へ：掲載内容</Text></Pressable></View>
                </>}
                {step === 1 && <>
                  <Text style={styles.stepTitle}>掲載内容</Text>
                  <Field label={`タイトル（${info.titleMax}文字以内）`} value={title} onChangeText={setTitle} maxLength={info.titleMax} />
                  <Field label={`説明文（${info.descriptionMax}文字以内）`} value={description} onChangeText={setDescription} maxLength={info.descriptionMax} />
                  <Field label="リンク先（任意）" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://example.com" />
                  <Pressable style={styles.imagePick} onPress={() => pickImage(setImage)}><Text style={styles.linkButton}>{image ? '画像を選び直す' : '画像を選択（任意・横長3:2）'}</Text></Pressable>
                  {!!image && <Image source={{ uri: image }} style={styles.preview} alt="" />}
                  <AdBannerView title={title} description={description} imageUrl="" by={by} />
                  <Text style={styles.stepTitle}>{placement === 'list' ? 'どの業種の方に出しますか' : '特に届けたい業種'}</Text>
                  <View style={styles.tags}>
                    <Pressable style={[styles.tag, industry === '' && styles.tagOn]} onPress={() => setIndustry('')}><Text style={[styles.tagText, industry === '' && styles.tagTextOn]}>{placement === 'list' ? 'すべての業種' : '業種を選ばない'}</Text></Pressable>
                    {industryCatalog.map((group) => <Pressable key={group.name} style={[styles.tag, industry === group.name && styles.tagOn]} onPress={() => setIndustry(group.name)}><Text style={[styles.tagText, industry === group.name && styles.tagTextOn]}>{group.name}</Text></Pressable>)}
                  </View>
                  <Text style={styles.note}>{placement === 'list' ? '業種を選ぶと、その業種を登録している方にだけ出ます。' : 'バナーは会員全員に出ます。業種を選ぶと、その方の画面で先に回ります。'}</Text>
                  <View style={styles.nav}><Pressable onPress={() => setStep(0)}><Text style={styles.linkButton}>戻る</Text></Pressable><Pressable style={[styles.next, !title.trim() && styles.disabled]} disabled={!title.trim()} onPress={() => setStep(2)}><Text style={styles.nextText}>{title.trim() ? '次へ：掲載期間' : 'タイトルをご入力ください'}</Text></Pressable></View>
                </>}
                {step === 2 && <>
                  <Text style={styles.stepTitle}>掲載期間</Text>
                  <Calendar days={calendar} start={start} span={days} onPick={setStart} />
                  <Text style={styles.stepTitle}>掲載日数　{days}日（{MIN_DAYS}〜{info.maxDays}日）</Text>
                  <View style={styles.dayRow}>
                    <Pressable style={styles.dayBtn} onPress={() => setDays((value) => Math.max(MIN_DAYS, value - 1))}><Text>−</Text></Pressable>
                    <Pressable style={styles.dayBtn} onPress={() => setDays((value) => Math.min(info.maxDays, value + 1))}><Text>＋</Text></Pressable>
                  </View>
                  {campaign && <View style={styles.quote}><Text style={styles.quoteTitle}>0円</Text><Text style={styles.quoteNote}>{until}までは掲載料が無料です</Text></View>}
                  <Text style={styles.note}>{!start ? 'カレンダーから開始日をお選びください' : periodOpen ? `掲載期間　${formatRange(start, end)}` : '満枠の日が含まれています。日数を短くするか、開始日を変えてください。'}</Text>
                  <View style={styles.nav}><Pressable onPress={() => setStep(1)}><Text style={styles.linkButton}>戻る</Text></Pressable><Pressable style={[styles.next, (!start || !periodOpen) && styles.disabled]} disabled={!start || !periodOpen} onPress={() => setStep(3)}><Text style={styles.nextText}>次へ：内容のご確認</Text></Pressable></View>
                </>}
                {step === 3 && <>
                  <Text style={styles.stepTitle}>お申し込み内容</Text>
                  <AdBannerView title={title} description={description} imageUrl="" by={by} />
                  {!!image && <Image source={{ uri: image }} style={styles.preview} alt="" />}
                  <Text style={styles.note}>掲載枠　{current?.name}　{industry ? `${industry}の方へ` : '業種の指定なし'}</Text>
                  <Text style={styles.note}>掲載期間　{start && formatRange(start, end)}（{days}日間）</Text>
                  <Text style={styles.note}>リンク先　{linkUrl ? linkUrl.replace(/^https?:\/\//, '') : '設定なし'}</Text>
                  {campaign && <View style={styles.quote}><Text style={styles.quoteTitle}>お支払い額 0円</Text><Text style={styles.quoteNote}>{until}まで無料</Text></View>}
                  <View style={styles.nav}>
                    <Pressable onPress={() => setStep(2)}><Text style={styles.linkButton}>戻る</Text></Pressable>
                    <Pressable style={[styles.next, (busy || !campaign) && styles.disabled]} disabled={busy || !campaign || !periodOpen} onPress={submit}>
                      <Text style={styles.nextText}>{busy ? '処理しています…' : campaign ? '無料で申し込む' : 'アプリでは受け付けていません'}</Text>
                    </Pressable>
                  </View>
                  {!campaign && <Text style={styles.note}>無料期間が終わったあとのお申し込みは、アプリでは受け付けていません。</Text>}
                </>}
              </View>
            )}
            {editing && <>
              <Text style={styles.stepTitle}>掲載内容を変更</Text>
              <Field label="タイトル" value={title} onChangeText={setTitle} maxLength={info?.titleMax ?? 30} />
              <Field label="説明文" value={description} onChangeText={setDescription} maxLength={info?.descriptionMax ?? 80} />
              <Field label="リンク先" value={linkUrl} onChangeText={setLinkUrl} />
              <Pressable onPress={() => pickImage(setImage)}><Text style={styles.linkButton}>{image ? '画像を選び直す' : '画像を変更する'}</Text></Pressable>
              <View style={styles.nav}><Pressable onPress={() => setEditing(null)}><Text style={styles.linkButton}>キャンセル</Text></Pressable><Pressable style={styles.next} onPress={saveEdit} disabled={busy}><Text style={styles.nextText}>{busy ? '保存しています…' : '変更を保存'}</Text></Pressable></View>
            </>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Field({ label, value, onChangeText, maxLength, placeholder }: { label: string; value: string; onChangeText: (value: string) => void; maxLength?: number; placeholder?: string }) {
  return <View style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} maxLength={maxLength} placeholder={placeholder} placeholderTextColor="#8A97AB" style={styles.input} /></View>;
}

function Calendar({ days, start, span, onPick }: { days: AdCalendarDay[]; start: string; span: number; onPick: (date: string) => void }) {
  const [cursor, setCursor] = useState(days[0]?.date.slice(0, 7) ?? '');
  const monthDays = days.filter((day) => day.date.startsWith(cursor));
  const end = start ? shiftDate(start, span - 1) : '';
  return (
    <View>
      <View style={styles.dayRow}>
        <Pressable onPress={() => { const index = days.findIndex((day) => day.date.startsWith(cursor)); const prev = days[Math.max(0, index - 1)]; if (prev) setCursor(prev.date.slice(0, 7)); }}><Text style={styles.linkButton}>前の月</Text></Pressable>
        <Text style={styles.stepTitle}>{cursor.replace('-', '年')}月</Text>
        <Pressable onPress={() => { const last = [...days].reverse().find((day) => day.date.startsWith(cursor)); const next = days[days.findIndex((day) => day.date === last?.date) + 1]; if (next) setCursor(next.date.slice(0, 7)); }}><Text style={styles.linkButton}>次の月</Text></Pressable>
      </View>
      <View style={styles.cal}>{monthDays.map((day) => {
        const inRange = !!start && day.date >= start && day.date <= end;
        return (
          <Pressable key={day.date} style={[styles.cell, day.remaining <= 0 && styles.cellFull, inRange && styles.cellOn, day.date === start && styles.cellStart]} disabled={day.remaining <= 0} onPress={() => onPick(day.date)}>
            <Text style={styles.cellDay}>{Number(day.date.slice(8))}</Text>
            <Text style={styles.cellRemain}>{day.remaining <= 0 ? '満' : day.remaining}</Text>
          </Pressable>
        );
      })}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,28,48,0.45)' },
  sheet: { maxHeight: '92%', paddingTop: 8, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: '#fff' },
  handle: { width: 42, height: 5, alignSelf: 'center', borderRadius: 99, backgroundColor: '#D5DEEA' },
  head: { paddingHorizontal: 18, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: AppColors.ink, fontSize: 22, fontWeight: '900' },
  close: { color: '#66758C', fontSize: 28, lineHeight: 30 },
  lead: { paddingHorizontal: 18, paddingBottom: 8, color: '#52637A', fontSize: 13, lineHeight: 20 },
  body: { padding: 18, paddingBottom: 36, gap: 12 },
  quote: { padding: 13, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#E7D7C4', borderRadius: 12, backgroundColor: '#FFF6F0' },
  quoteTitle: { color: AppColors.ink, fontSize: 18, fontWeight: '900' },
  quoteNote: { color: '#7A6248', fontSize: 12, fontWeight: '800' },
  cta: { minHeight: 72, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 15, backgroundColor: AppColors.accent },
  ctaTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  ctaNote: { marginTop: 4, color: 'rgba(255,255,255,0.9)', fontSize: 11, fontWeight: '800' },
  ctaGo: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.22)', color: '#fff', fontSize: 18, fontWeight: '900', textAlign: 'center', lineHeight: 30 },
  note: { color: '#62728A', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  slot: { gap: 8, padding: 12, borderWidth: 1, borderColor: AppColors.line, borderRadius: 14 },
  slotHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotRange: { color: AppColors.ink, fontSize: 13, fontWeight: '900' },
  pill: { overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99, fontSize: 11, fontWeight: '900' },
  pillLive: { backgroundColor: '#E7F8EE', color: '#0B7A43' },
  pillDone: { backgroundColor: '#EEF1F5', color: '#71809A' },
  link: { color: '#62728A', fontSize: 12, fontWeight: '700' },
  slotActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  linkButton: { color: AppColors.blue, fontSize: 13, fontWeight: '800' },
  danger: { color: '#B42318', fontSize: 13, fontWeight: '800' },
  flow: { gap: 10 },
  steps: { flexDirection: 'row', justifyContent: 'space-between' },
  step: { alignItems: 'center', gap: 4, width: '24%' },
  stepNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#E8EEF6', color: '#66758C', fontWeight: '900', textAlign: 'center', lineHeight: 26 },
  stepNow: { backgroundColor: AppColors.blue, color: '#fff' },
  stepDone: { backgroundColor: '#0B7A43', color: '#fff' },
  stepName: { color: '#334966', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  stepTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '900' },
  place: { padding: 12, gap: 3, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12 },
  placeOn: { borderColor: AppColors.blue, backgroundColor: '#F4F8FF' },
  placeTitle: { color: AppColors.ink, fontSize: 15, fontWeight: '900' },
  fit: { color: '#7A5A12', fontSize: 12, fontWeight: '800' },
  remain: { color: AppColors.blueDark, fontSize: 12, fontWeight: '900' },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  next: { minHeight: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: AppColors.accent },
  nextText: { color: '#fff', fontWeight: '900' },
  disabled: { opacity: 0.45 },
  field: { gap: 4 },
  fieldLabel: { color: '#39475C', fontSize: 12, fontWeight: '800' },
  input: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 10, backgroundColor: '#fff', color: AppColors.ink },
  imagePick: { minHeight: 44, alignItems: 'flex-start', justifyContent: 'center' },
  preview: { width: '100%', aspectRatio: 3 / 2, borderRadius: 12, backgroundColor: '#E8EEF6' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 99, backgroundColor: '#EEF3FA' },
  tagOn: { backgroundColor: '#0F5FC4' },
  tagText: { color: '#243B5C', fontSize: 12, fontWeight: '800' },
  tagTextOn: { color: '#fff' },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#EEF3FA' },
  cal: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: 42, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#F4F7FB' },
  cellFull: { opacity: 0.35 },
  cellOn: { backgroundColor: '#FFE7DC' },
  cellStart: { backgroundColor: AppColors.accent },
  cellDay: { color: AppColors.ink, fontSize: 12, fontWeight: '800' },
  cellRemain: { color: '#7B899D', fontSize: 9 },
});
