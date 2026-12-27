import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AdBannerView } from '@/components/cards';
import { AppColors } from '@/constants/app';
import { getIndustryGroup, industryCatalog } from '@/constants/industries';
import { adHistoryApi, adOfferApi, draftApi, type AdCalendarDay, type AdDay, type AdExtendPreview, type AdOfferInfo, type AdSlot } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { adSlotRemainLabel } from '@/lib/ad-slot-remain';
import { adTone, endedAdEditNote, formatDay, formatRange, placementName, shiftDate } from '@/lib/board-view';
import { mobileAdIntakeAllowed } from '@/lib/mobile-ad-intake';

const MIN_DAYS = 2;
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function inclusiveDays(start: string, endDate: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0;
  return Math.round((to - from) / 86400000) + 1;
}

function adToday() {
  return new Date().toISOString().slice(0, 10);
}

function extendFromDate(ad: AdSlot, preview?: AdExtendPreview | null) {
  if (preview?.extraFrom) return preview.extraFrom;
  const now = adToday();
  if (ad.endDate && ad.endDate < now) return now;
  return ad.endDate ? shiftDate(ad.endDate, 1) : now;
}

function extendNewEndDate(ad: AdSlot, extraDays: number, preview?: AdExtendPreview | null) {
  return shiftDate(extendFromDate(ad, preview), Math.max(1, extraDays) - 1);
}

function extendRangeStart(ad: AdSlot, preview?: AdExtendPreview | null) {
  if (ad.endDate && ad.endDate < adToday()) return extendFromDate(ad, preview);
  return ad.startDate;
}

export function AdOfferSheet({ seed, onClose }: { seed: { title?: string; description?: string; draftId?: string; editId?: string; extendId?: string } | null; onClose: () => void }) {
  const board = useBoard();
  const canAcceptNew = mobileAdIntakeAllowed(board.stats);
  const by = board.stats?.company || board.stats?.displayName || '';

  const [info, setInfo] = useState<AdOfferInfo | null>(null);
  const [historySlots, setHistorySlots] = useState<AdSlot[]>([]);
  const [error, setError] = useState('');
  const [flow, setFlow] = useState(Boolean(seed?.title || seed?.description));
  const [step, setStep] = useState(0);
  const [placement, setPlacement] = useState('banner');
  const [title, setTitle] = useState(seed?.title ?? '');
  const [description, setDescription] = useState(seed?.description ?? '');
  const [linkUrl, setLinkUrl] = useState('');
  const [image, setImage] = useState('');
  const [industry, setIndustry] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [days, setDays] = useState(30);
  const [draftId, setDraftId] = useState(seed?.draftId ?? '');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<AdSlot | null>(null);
  const [extending, setExtending] = useState<AdSlot | null>(null);
  const [extendPreview, setExtendPreview] = useState<AdExtendPreview | null>(null);
  const [extendDays, setExtendDays] = useState(1);
  const [reportId, setReportId] = useState('');
  const [stats, setStats] = useState<{ slot: AdSlot; days: AdDay[] } | null>(null);
  const [statsError, setStatsError] = useState('');
  const [withdrawing, setWithdrawing] = useState<AdSlot | null>(null);
  const initialSeed = useRef(seed);
  const scrollRef = useRef<ScrollView>(null);

  function closeSheet() {
    if (withdrawing) { setWithdrawing(null); return; }
    onClose();
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (withdrawing) { setWithdrawing(null); return true; }
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, withdrawing]);

  useEffect(() => {
    let alive = true;
    const openedWith = initialSeed.current;
    adOfferApi.info().then((next) => {
      if (!alive) return;
      setInfo(next);
      setError('');
      setDays((current) => Math.max(MIN_DAYS, Math.min(current, next.maxDays || 30)));
      const first = (next.calendars.banner ?? []).find((day) => day.remaining > 0);
      setStart(first?.date ?? '');
      if (first?.date) {
        const span = Math.max(MIN_DAYS, Math.min(30, next.maxDays || 30));
        setDays(span);
        setEnd(shiftDate(first.date, span - 1));
      }
      const ownIndustry = board.stats?.industries?.[0] || '';
      if (ownIndustry) setIndustry(getIndustryGroup(ownIndustry)?.name ?? '');
      if (!openedWith?.title && !openedWith?.description && !openedWith?.editId && !openedWith?.extendId && next.eligible && next.slots.length === 0) setFlow(true);
      const wantedId = openedWith?.editId || openedWith?.extendId;
      const openManaged = (managed: AdSlot | undefined) => {
        if (managed && openedWith?.editId) beginEdit(managed);
        if (managed && openedWith?.extendId) void beginExtend(managed);
      };
      const managed = next.slots.find((ad) => ad.id === wantedId);
      if (managed) openManaged(managed);
      else if (wantedId) {
        // 90日より前の履歴は /api/ads に出ない。自分の投稿から編集するときは履歴から拾う。
        adHistoryApi.mine().then((result) => {
          if (!alive) return;
          const found = result.ads.find((ad) => ad.id === wantedId);
          if (!found) return;
          setHistorySlots((current) => current.some((ad) => ad.id === found.id) ? current : [found, ...current]);
          openManaged(found);
        }).catch(() => undefined);
      }
      if (openedWith?.draftId) {
        draftApi.list('ad').then((result) => {
          const found = result.drafts.find((item) => item.id === openedWith.draftId);
          if (!found || !alive) return;
          const payload = found.payload;
          setTitle(String(payload.title ?? openedWith.title ?? ''));
          setDescription(String(payload.description ?? openedWith.description ?? ''));
          setLinkUrl(String(payload.linkUrl ?? ''));
          if (typeof payload.placement === 'string') setPlacement(payload.placement);
          if (typeof payload.industry === 'string') setIndustry(payload.industry);
          if (typeof payload.start === 'string') setStart(payload.start);
          if (typeof payload.end === 'string') setEnd(payload.end);
          if (typeof payload.days === 'number') setDays(payload.days);
          setFlow(true);
        }).catch(() => undefined);
      }
    }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : '読み込めませんでした。'); });
    return () => { alive = false; };
  }, [board.stats?.industries]);

  const calendar = useMemo(() => info?.calendars[placement] ?? [], [info, placement]);
  const current = info?.placements.find((item) => item.key === placement) ?? info?.placements[0];
  const periodOpen = useMemo(() => {
    if (!start || !end) return false;
    const span = inclusiveDays(start, end);
    const inRange = calendar.filter((day) => day.date >= start && day.date <= end);
    return span >= MIN_DAYS && inRange.length === span && inRange.every((day) => day.remaining > 0);
  }, [calendar, end, start]);

  async function pickImage(setter: (uri: string) => void) {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    if ((picked.assets[0].fileSize ?? 0) > 60 * 1024 * 1024) return Alert.alert('画像が大きすぎます。別の画像をお試しください。');
    const ready = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 1200 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
    setter(ready.uri);
  }

  function appendImage(body: FormData) {
    if (image) body.append('image', { uri: image, name: 'ad.jpg', type: 'image/jpeg' } as unknown as Blob);
  }

  async function reload() {
    const next = await adOfferApi.info();
    setInfo(next);
    if (historySlots.length) {
      const history = await adHistoryApi.mine().catch(() => null);
      if (history) setHistorySlots(history.ads.filter((ad) => historySlots.some((item) => item.id === ad.id) && !next.slots.some((item) => item.id === ad.id)));
    }
    void board.refresh();
  }

  async function submit() {
    if (busy || !periodOpen || !info?.eligible || !mobileAdIntakeAllowed(board.stats)) return;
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
      appendImage(body);
      const result = await adOfferApi.checkout(body);
      if (result.free !== true || result.url) {
        Alert.alert('掲載を受け付けられませんでした', '掲載状況を読み直してお試しください。');
        return;
      }
      if (draftId) await draftApi.remove(draftId).catch(() => undefined);
      Alert.alert('申し込みました', '掲載を受け付けました。');
      setFlow(false);
      setStep(0);
      setTitle('');
      setDescription('');
      setLinkUrl('');
      setImage('');
      setIndustry('');
      setStart('');
      await reload();
    } catch {
      Alert.alert('申し込めませんでした', '掲載枠の空きと入力内容をご確認ください。');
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
      body.append('industry', industry);
      appendImage(body);
      await adOfferApi.update(editing.id, body);
      setEditing(null);
      setImage('');
      await reload();
    } catch (cause) {
      Alert.alert('保存できませんでした', cause instanceof Error ? cause.message : '');
    } finally { setBusy(false); }
  }

  async function confirmWithdraw() {
    if (!withdrawing || busy) return;
    setBusy(true);
    try {
      await adHistoryApi.withdraw(withdrawing.id);
      setWithdrawing(null);
      await reload();
    } catch (cause) {
      Alert.alert('取り下げられませんでした', cause instanceof Error ? cause.message : '');
    } finally { setBusy(false); }
  }

  function openReport(ad: AdSlot) {
    if (reportId === ad.id) { setReportId(''); return; }
    setReportId(ad.id);
    setStats(null);
    setStatsError('');
    adOfferApi.stats(ad.id).then((result) => setStats(result)).catch(() => setStatsError('成果を読み込めませんでした。'));
  }

  function beginEdit(ad: AdSlot) {
    if (!adTone(ad).editable) return;
    setEditing(ad);
    setExtending(null);
    setExtendPreview(null);
    setExtendDays(1);
    setTitle(ad.title);
    setDescription(ad.description);
    setLinkUrl(ad.linkUrl);
    setIndustry(ad.industry);
    setImage('');
    setFlow(false);
    setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 80);
    if (adTone(ad).tone === 'past') {
      adOfferApi.extendPreview(ad.id).then((preview) => {
        setExtendPreview(preview);
        setExtendDays(preview.extraDaysMax > 0 ? 1 : 0);
      }).catch((cause) => {
        setExtendPreview({ id: ad.id, startDate: ad.startDate, endDate: ad.endDate, placement: ad.placement, canExtend: false, reason: cause instanceof Error ? cause.message : '延長できる日数を確認できませんでした。', extraDaysMax: 0, extraFrom: '', days: [] });
        setExtendDays(0);
      });
    }
  }

  async function beginExtend(ad: AdSlot) {
    setEditing(null);
    setExtending(ad);
    setExtendPreview(null);
    setExtendDays(1);
    setFlow(false);
    try {
      const preview = await adOfferApi.extendPreview(ad.id);
      setExtendPreview(preview);
      setExtendDays(preview.extraDaysMax > 0 ? 1 : 0);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (cause) {
      setExtending(null);
      Alert.alert('延長できる日数を確認できませんでした', cause instanceof Error ? cause.message : '');
    }
  }

  async function saveExtend() {
    const target = extending ?? (editing && adTone(editing).tone === 'past' ? editing : null);
    if (!target || !extendPreview?.canExtend || busy) return;
    if (!mobileAdIntakeAllowed(board.stats)) {
      Alert.alert('掲載期間を延長できません', '現在、アプリでは掲載期間の延長を受け付けていません。');
      return;
    }
    setBusy(true);
    try {
      const result = await adOfferApi.extend(target.id, extendDays);
      if (result.url) {
        Alert.alert('掲載期間を延長できません', '現在、アプリでは掲載期間の延長を受け付けていません。');
        return;
      }
      setExtending(null);
      setEditing(null);
      setExtendPreview(null);
      Alert.alert('延長しました', result.message || '掲載期間を延長しました。');
      await reload();
    } catch (cause) {
      Alert.alert('延長できませんでした', cause instanceof Error ? cause.message : '');
    } finally { setBusy(false); }
  }

  const canCreate = canAcceptNew && info?.eligible === true;
  const full = info != null && !info.placements.some((item) =>
    info.calendars[item.key]?.some((day) => day.remaining > 0),
  );
  const showingFlow = canCreate && !full && flow;
  const lead = withdrawing
    ? '取り下げると、その場で出なくなります。'
    : editing ? 'タイトル・説明文・リンク先・画像・届けたい業種を直せます。掲載が終わった広告は、空き枠があればこの画面から期間を延ばせます。'
    : extending ? '空き枠がある日だけ、掲載期間を延ばせます。'
    : canCreate ? '掲載する場所、内容、期間を指定できます。' : 'ご自身の広告の掲載状況や実績を確認できます。';

  return (
    <View style={styles.scrim}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.dismiss} onPress={closeSheet} accessibilityLabel="閉じる" />
        <View style={styles.sheet}>
          <View style={styles.top}>
            <View style={styles.handle} />
            <Pressable style={styles.close} onPress={closeSheet} hitSlop={8} accessibilityRole="button" accessibilityLabel="閉じる">
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          <Text style={styles.title}>{withdrawing ? '掲載を取り下げますか' : editing ? '掲載内容を編集' : extending ? '掲載期間を延長' : canCreate ? '広告を出す' : '広告の管理'}</Text>
          <Text style={styles.lead}>{lead}</Text>
          <ScrollView ref={scrollRef} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {withdrawing ? (
              <View style={styles.confirm}>
                <Text style={styles.confirmTitle}>{withdrawing.title || '（内容が未入力）'}</Text>
                <Text style={styles.note}>{placementName(withdrawing.placement)}・{formatRange(withdrawing.startDate, withdrawing.endDate)}</Text>
                <Text style={styles.note}><Text style={styles.strong}>元に戻すことはできません。</Text>空いた枠はほかの方がお申し込みになれる状態に戻るため、あとから掲載を再開することはできません。</Text>
                <Text style={styles.note}>これまでの表示数・クリック数のレポートは、そのまま残ります。</Text>
                <Pressable style={[styles.dangerBtn, busy && styles.disabled]} disabled={busy} onPress={confirmWithdraw}>
                  <Text style={styles.dangerBtnText}>{busy ? '取り下げています…' : '取り下げる'}</Text>
                </Pressable>
                <Pressable style={styles.backBtn} disabled={busy} onPress={() => setWithdrawing(null)}>
                  <Text style={styles.backBtnText}>やめる</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {!info && !error ? <ActivityIndicator color={AppColors.blue} /> : null}
                {!!error && <Text style={styles.note}>{error}</Text>}
                {info && !canCreate && !info.slots.length && !historySlots.length ? <Text style={styles.note}>管理できる広告はまだありません。</Text> : null}
                {info && canCreate && full && !editing && !extending ? <Text style={styles.note}>ただいま{info.daysAhead || 60}日先まで、選べる掲載枠はありません。</Text> : null}
                {info && canCreate && !full && !flow && !editing && !extending ? (
                  <Pressable style={styles.cta} onPress={() => { setStep(0); setFlow(true); }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.ctaTitle}>新規掲載を申し込む</Text>
                      <Text style={styles.ctaNote}>4ステップで完了します</Text>
                    </View>
                    <Text style={styles.ctaGo}>›</Text>
                  </Pressable>
                ) : null}

                {info && !showingFlow && [...historySlots.filter((ad) => !info.slots.some((item) => item.id === ad.id)), ...info.slots]
                  .filter((ad) => !editing || ad.id === editing.id)
                  .map((ad) => {
                  const state = adTone(ad);
                  const showReport = ad.viewCount > 0 || state.tone !== 'soon';
                  return (
                    <View key={ad.id} style={[styles.slot, state.tone === 'past' && styles.slotPast]}>
                      <View style={styles.slotHead}>
                        <Text style={styles.slotRange}>{formatRange(ad.startDate, ad.endDate)}</Text>
                        <Text style={[styles.pill, pillStyle(state.tone)]}>{state.label}</Text>
                      </View>
                      {editing?.id === ad.id ? (
                        <View style={styles.flow}>
                          {state.tone === 'past' && <Text style={styles.note}>{endedAdEditNote}</Text>}
                          <Field label={`タイトル（${info.titleMax}文字以内）`} value={title} onChangeText={setTitle} maxLength={info.titleMax} placeholder="例：内装工事の職人を募集しています" />
                          <Field label={`説明文（${info.descriptionMax}文字以内）`} value={description} onChangeText={setDescription} maxLength={info.descriptionMax} multiline placeholder="例：都内の店舗改装。継続的にお取引いただける方を募集" />
                          <Field label="リンク先（任意・広告を押したときに開くページ）" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://example.com" />
                          <Pressable style={styles.imagePick} onPress={() => pickImage(setImage)}>
                            <Text style={styles.imagePickText}>{image ? '画像を選び直す' : '画像を変更する'}</Text>
                          </Pressable>
                          {!image && !!ad.imageUrl && <Text style={styles.note}>いまの画像のままにする場合は、そのまま保存してください</Text>}
                          <View style={styles.industryBox}>
                            <Text style={styles.fieldLabel}>届けたい業種（任意）</Text>
                            <View style={styles.tags}>
                              <Pressable style={[styles.tag, industry === '' && styles.tagOn]} onPress={() => setIndustry('')}>
                                <Text style={[styles.tagText, industry === '' && styles.tagTextOn]}>指定しない</Text>
                              </Pressable>
                              {industryCatalog.map((group) => (
                                <Pressable key={group.name} style={[styles.tag, industry === group.name && styles.tagOn]} onPress={() => setIndustry(group.name)}>
                                  <Text style={[styles.tagText, industry === group.name && styles.tagTextOn]}>{group.name}</Text>
                                </Pressable>
                              ))}
                            </View>
                          </View>
                          <Text style={styles.previewLabel}>掲載イメージ</Text>
                          <AdBannerView title={title} description={description} imageUrl={image || ad.imageUrl} by={by} radius={12} />
                          <View style={styles.nav}>
                            <Pressable style={styles.backBtn} onPress={() => setEditing(null)} disabled={busy}><Text style={styles.backBtnText}>キャンセル</Text></Pressable>
                            <Pressable style={[styles.next, busy && styles.disabled]} onPress={saveEdit} disabled={busy}><Text style={styles.nextText}>{busy ? '保存しています…' : '変更を保存'}</Text></Pressable>
                          </View>
                          {state.tone === 'past' && (
                            <View style={styles.flow}>
                              <Text style={styles.stepTitle}>掲載期間の延長（再掲載）</Text>
                              <Text style={styles.note}>空き枠がある日だけ、本日から掲載を再開できます。内容の保存とは別に操作します。</Text>
                              {!extendPreview ? <Text style={styles.note}>延長できる日数を確認しています…</Text>
                                : !extendPreview.canExtend ? <Text style={[styles.note, styles.remainFull]}>{extendPreview.reason || '現在空き枠がないため延長できません。'}</Text>
                                : <>
                                    <Text style={styles.extendMax}>あと{extendPreview.extraDaysMax}日まで延長できます。</Text>
                                    <View style={styles.dayRow}>
                                      <Pressable style={styles.dayBtn} onPress={() => setExtendDays((value) => Math.max(1, value - 1))}><Text style={styles.dayBtnText}>−</Text></Pressable>
                                      <Text style={styles.dayCount}>{extendDays}日</Text>
                                      <Pressable style={styles.dayBtn} onPress={() => setExtendDays((value) => Math.min(extendPreview.extraDaysMax, value + 1))}><Text style={styles.dayBtnText}>＋</Text></Pressable>
                                    </View>
                                    <Text style={styles.note}>延長後の掲載期間　{formatRange(extendRangeStart(ad, extendPreview), extendNewEndDate(ad, extendDays, extendPreview))}（終了日 {formatDay(extendNewEndDate(ad, extendDays, extendPreview))}）</Text>
                                  </>}
                              {extendPreview?.canExtend && canAcceptNew && <Pressable style={[styles.next, busy && styles.disabled]} onPress={saveExtend} disabled={busy}><Text style={styles.nextText}>{busy ? '処理しています…' : '延長する'}</Text></Pressable>}
                              {extendPreview?.canExtend && !canAcceptNew && <Text style={styles.note}>現在、アプリでは掲載期間の延長を受け付けていません。</Text>}
                            </View>
                          )}
                        </View>
                      ) : extending?.id === ad.id ? (
                        <View style={styles.flow}>
                          <Text style={styles.stepTitle}>掲載期間を延長する</Text>
                          <Text style={styles.note}>{state.tone === 'past' ? '掲載は終わっています。本日から空き枠がある日だけ、再掲載できます。' : `いまの掲載終了日は${formatDay(ad.endDate)}です。空き枠がある日だけ延長できます。`}</Text>
                          {!extendPreview ? <Text style={styles.note}>延長できる日数を確認しています…</Text>
                            : !extendPreview.canExtend ? <Text style={[styles.note, styles.remainFull]}>{extendPreview.reason || '現在空き枠がないため延長できません。'}</Text>
                            : <>
                                <Text style={styles.extendMax}>あと{extendPreview.extraDaysMax}日まで延長できます。</Text>
                                <View style={styles.dayRow}>
                                  <Pressable style={styles.dayBtn} onPress={() => setExtendDays((value) => Math.max(1, value - 1))}><Text style={styles.dayBtnText}>−</Text></Pressable>
                                  <Text style={styles.dayCount}>{extendDays}日</Text>
                                  <Pressable style={styles.dayBtn} onPress={() => setExtendDays((value) => Math.min(extendPreview.extraDaysMax, value + 1))}><Text style={styles.dayBtnText}>＋</Text></Pressable>
                                </View>
                                <Text style={styles.note}>延長後の掲載期間　{formatRange(extendRangeStart(ad, extendPreview), extendNewEndDate(ad, extendDays, extendPreview))}（終了日 {formatDay(extendNewEndDate(ad, extendDays, extendPreview))}）</Text>
                              </>}
                          <View style={styles.nav}>
                            <Pressable style={styles.backBtn} onPress={() => { setExtending(null); setExtendPreview(null); }} disabled={busy}><Text style={styles.backBtnText}>キャンセル</Text></Pressable>
                            {extendPreview?.canExtend && canAcceptNew && <Pressable style={[styles.next, busy && styles.disabled]} onPress={saveExtend} disabled={busy}><Text style={styles.nextText}>{busy ? '処理しています…' : '延長する'}</Text></Pressable>}
                          </View>
                          {extendPreview?.canExtend && !canAcceptNew && <Text style={styles.note}>現在、アプリでは掲載期間の延長を受け付けていません。</Text>}
                        </View>
                      ) : (
                        <>
                          <AdBannerView title={ad.title} description={ad.description} imageUrl={ad.imageUrl} by={by} radius={12} />
                          <View style={styles.slotFoot}>
                            <Text style={styles.link} numberOfLines={1}>{ad.linkUrl ? ad.linkUrl.replace(/^https?:\/\//, '') : 'リンク先なし'}</Text>
                            {state.editable && <Pressable style={styles.editBtn} onPress={() => beginEdit(ad)}><Text style={styles.editBtnText}>編集する</Text></Pressable>}
                          </View>
                          {state.tone === 'past' && state.editable && <Text style={styles.note}>{endedAdEditNote}</Text>}
                          {state.extendable && <Pressable style={styles.extendBtn} onPress={() => void beginExtend(ad)}><Text style={styles.extendBtnText}>掲載期間を延長する</Text></Pressable>}
                          {state.tone === 'live' && <Pressable onPress={() => setWithdrawing(ad)}><Text style={styles.danger}>掲載を取り下げる</Text></Pressable>}
                          {showReport && <Pressable style={styles.reportBtn} onPress={() => openReport(ad)}><Text style={styles.reportText}>{reportId === ad.id ? 'レポートを閉じる' : '掲載レポートを見る'} {reportId === ad.id ? '▴' : '▾'}</Text></Pressable>}
                          {reportId === ad.id && (statsError
                            ? <Text style={styles.note}>{statsError}</Text>
                            : stats ? <AdReport slot={stats.slot} days={stats.days} /> : <Text style={styles.note}>読み込んでいます…</Text>)}
                        </>
                      )}
                    </View>
                  );
                })}

                {showingFlow && info && (
                  <View style={styles.flow}>
                    <View style={styles.steps}>{['掲載枠', '掲載内容', '掲載期間', 'ご確認'].map((name, index) => (
                      <View key={name} style={styles.step}>
                        <Text style={[styles.stepNo, index === step && styles.stepNow, index < step && styles.stepDone]}>{index < step ? '✓' : index + 1}</Text>
                        <Text style={[styles.stepName, index === step && styles.stepNameNow, index < step && styles.stepNameDone]}>{name}</Text>
                      </View>
                    ))}</View>

                    {step === 0 && <>
                      <Text style={styles.stepTitle}>掲載枠</Text>
                      <Text style={styles.note}>どこに出すかをお選びください。場所によって枠数と見え方が変わります。</Text>
                      {info.placements.map((item) => {
                        const daysOf = info.calendars[item.key] ?? [];
                        const first = daysOf.find((day) => day.remaining > 0);
                        const fromToday = Boolean(first && daysOf[0] && first.date === daysOf[0].date);
                        const picked = placement === item.key;
                        return (
                          <Pressable key={item.key} style={[styles.place, picked && styles.placeOn]} onPress={() => { setPlacement(item.key); const openDay = (info.calendars[item.key] ?? []).find((day) => day.remaining > 0); setStart(openDay?.date ?? ''); setEnd(openDay?.date ? shiftDate(openDay.date, days - 1) : ''); }} accessibilityRole="button" accessibilityState={{ selected: picked }}>
                            <PlacementDemo placement={item.key} />
                            <View style={{ flex: 1, gap: 3 }}>
                              <Text style={styles.placeTitle}>{item.name}</Text>
                              <Text style={styles.note}>{item.where}</Text>
                              <Text style={styles.note}>{item.detail}</Text>
                              <View style={[styles.fitBox, picked && styles.fitBoxOn]}>
                                <Text style={styles.fitLabel}>こんな人におすすめ</Text>
                                <Text style={styles.fit}>{item.fit}</Text>
                              </View>
                              <View style={[styles.remainBox, !first && styles.remainFullBox]}>
                                <Text style={[styles.remain, !first && styles.remainFull]}>{adSlotRemainLabel(first?.remaining, item.slots)}</Text>
                                {!!first && <View style={styles.remainMeter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                                  <View style={[styles.remainMeterFill, { width: `${Math.round((first.remaining / item.slots) * 100)}%` }]} />
                                </View>}
                                {!!first && <Text style={styles.remainNote}>{fromToday ? '今日から出せます' : `${formatDay(first.date)}から出せます`}</Text>}
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}
                      <View style={styles.nav}>
                        <Pressable style={styles.backBtn} onPress={() => setFlow(false)}><Text style={styles.backBtnText}>キャンセル</Text></Pressable>
                        <Pressable style={styles.next} onPress={() => setStep(1)}><Text style={styles.nextText}>次へ：掲載内容</Text></Pressable>
                      </View>
                    </>}

                    {step === 1 && <>
                      <Text style={styles.stepTitle}>掲載内容</Text>
                      <Text style={styles.note}>タイトルのみでも掲載できます。画像を添えると目に留まりやすくなります。</Text>
                      <Field label={`タイトル（${info.titleMax}文字以内）`} value={title} onChangeText={setTitle} maxLength={info.titleMax} placeholder="例：内装工事の職人を募集しています" />
                      <Field label={`説明文（${info.descriptionMax}文字以内）`} value={description} onChangeText={setDescription} maxLength={info.descriptionMax} multiline placeholder="例：都内の店舗改装。継続的にお取引いただける方を募集" />
                      <Field label="リンク先（任意・広告を押したときに開くページ）" value={linkUrl} onChangeText={setLinkUrl} placeholder="https://example.com" />
                      <Pressable style={styles.imagePick} onPress={() => pickImage(setImage)}>
                        <Text style={styles.imagePickText}>{image ? '画像を選び直す' : '画像を選択'}</Text>
                      </Pressable>
                      <Text style={styles.previewLabel}>掲載イメージ</Text>
                      <AdBannerView title={title} description={description} imageUrl={image} by={by} radius={12} />
                      <View style={styles.industryBox}>
                        <Text style={styles.fieldLabel}>届けたい業種（任意）</Text>
                        <View style={styles.tags}>
                          <Pressable style={[styles.tag, industry === '' && styles.tagOn]} onPress={() => setIndustry('')}>
                            <Text style={[styles.tagText, industry === '' && styles.tagTextOn]}>指定しない</Text>
                          </Pressable>
                          {industryCatalog.map((group) => (
                            <Pressable key={group.name} style={[styles.tag, industry === group.name && styles.tagOn]} onPress={() => setIndustry(group.name)}>
                              <Text style={[styles.tagText, industry === group.name && styles.tagTextOn]}>{group.name}</Text>
                            </Pressable>
                          ))}
                        </View>
                        <Text style={styles.note}>選んだ業種の方に先に出します。対象の方がいなければ、ほかの方にも出します。</Text>
                      </View>
                      <View style={styles.nav}>
                        <Pressable style={styles.backBtn} onPress={() => setStep(0)}><Text style={styles.backBtnText}>戻る</Text></Pressable>
                        <Pressable style={[styles.next, !title.trim() && styles.disabled]} disabled={!title.trim()} onPress={() => setStep(2)}>
                          <Text style={styles.nextText}>{title.trim() ? '次へ：掲載期間の指定' : 'タイトルをご入力ください'}</Text>
                        </Pressable>
                      </View>
                    </>}

                    {step === 2 && <>
                      <Text style={styles.stepTitle}>掲載期間</Text>
                      <Text style={styles.note}>カレンダーで開始日と終了日を選ぶと、その期間に絞れます。{placementName(placement)}は同一期間に{current?.slots}枠までです。</Text>
                      <Calendar days={calendar} start={start} end={end} onPick={(date) => {
                        if (!start || (start && end && start !== end)) {
                          setStart(date); setEnd(''); setDays(MIN_DAYS); return;
                        }
                        const nextStart = date < start ? date : start;
                        const nextEnd = date < start ? start : date;
                        const span = inclusiveDays(nextStart, nextEnd);
                        if (span < MIN_DAYS) { setStart(date); setEnd(''); return; }
                        if (span > info.maxDays) return;
                        setStart(nextStart); setEnd(nextEnd); setDays(span);
                      }} />
                      <Text style={[styles.note, start && !periodOpen && styles.remainFull]}>{!start
                        ? '開始日を選んでください'
                        : !end
                          ? '続けて終了日を選んでください'
                          : periodOpen
                            ? `掲載期間　${formatRange(start, end)}（${days}日）`
                            : 'ご指定の期間に満枠の日が含まれています。開始日か終了日を変えてください'}</Text>
                      <View style={styles.nav}>
                        <Pressable style={styles.backBtn} onPress={() => setStep(1)}><Text style={styles.backBtnText}>戻る</Text></Pressable>
                        <Pressable style={[styles.next, (!start || !periodOpen) && styles.disabled]} disabled={!start || !periodOpen} onPress={() => setStep(3)}><Text style={styles.nextText}>次へ：内容のご確認</Text></Pressable>
                      </View>
                    </>}

                    {step === 3 && <>
                      <Text style={styles.stepTitle}>お申し込み内容</Text>
                      <Text style={styles.note}>指定した期間に掲載されます。</Text>
                      <AdBannerView title={title} description={description} imageUrl={image} by={by} radius={12} />
                      <View style={styles.check}>
                        <Check label="掲載枠" value={`${placementName(placement)}`} note={`${current?.slots}枠のうち1枠／${industry ? `${industry}の方に先に` : 'すべての業種の方に'}`} />
                        <Check label="掲載期間" value={start ? formatRange(start, end) : ''} note={`${days}日間`} />
                        <Check label="リンク先" value={linkUrl ? linkUrl.replace(/^https?:\/\//, '') : '設定なし'} />
                      </View>
                      <Pressable style={styles.backBtn} disabled={busy} onPress={() => {
                        setBusy(true);
                        draftApi.save({ id: draftId || undefined, kind: 'ad', payload: { placement, title, description, linkUrl, industry, start, end, days } })
                          .then((result) => { setDraftId(result.draft.id); Alert.alert('下書きを保存しました', 'あとから「自分の投稿」で続きを書けます。'); })
                          .catch((cause) => Alert.alert('下書きを保存できませんでした', cause instanceof Error ? cause.message : ''))
                          .finally(() => setBusy(false));
                      }}><Text style={styles.backBtnText}>下書き保存</Text></Pressable>
                      <View style={styles.nav}>
                        <Pressable style={styles.backBtn} onPress={() => setStep(2)}><Text style={styles.backBtnText}>戻る</Text></Pressable>
                        <Pressable style={[styles.next, (busy || !periodOpen) && styles.disabled]} disabled={busy || !periodOpen} onPress={submit} accessibilityRole="button">
                          <Text style={styles.nextText}>{busy ? '処理しています…' : '掲載を申し込む'}</Text>
                        </Pressable>
                      </View>
                      <Text style={styles.note}>掲載内容は掲載開始後も変更できます。</Text>
                    </>}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function pillStyle(tone: string) {
  if (tone === 'live') return styles.pillLive;
  if (tone === 'todo') return styles.pillTodo;
  if (tone === 'soon') return styles.pillSoon;
  if (tone === 'stopped') return styles.pillStopped;
  return styles.pillPast;
}

function Field({ label, value, onChangeText, maxLength, multiline = false, placeholder }: { label: string; value: string; onChangeText: (value: string) => void; maxLength?: number; multiline?: boolean; placeholder?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} maxLength={maxLength} placeholder={placeholder} placeholderTextColor="#AAB4C2" multiline={multiline} textAlignVertical={multiline ? "top" : "center"} style={[styles.input, multiline && styles.multilineInput]} />
    </View>
  );
}

function Check({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={styles.checkRow}>
      <Text style={styles.checkLabel}>{label}</Text>
      <Text style={styles.checkValue}>{value}{!!note && <Text style={styles.checkNote}>{'\n'}{note}</Text>}</Text>
    </View>
  );
}

function PlacementDemo({ placement }: { placement: string }) {
  const banner = placement === 'banner';
  return (
    <View style={styles.demo}>
      {!banner && <View style={styles.demoHeader} />}
      {banner ? (
        <>
          <View style={[styles.demoBanner, styles.demoHere]}><Text style={styles.demoPr}>PR</Text></View>
          <View style={styles.demoCard} />
          <View style={styles.demoCard} />
        </>
      ) : (
        <>
          {[0, 1, 2].map((index) => <View key={index} style={[styles.demoLine, styles.demoHere]}><Text style={styles.demoPrSmall}>PR</Text></View>)}
          {[3, 4, 5].map((index) => <View key={index} style={styles.demoLine} />)}
        </>
      )}
      <View style={styles.demoNav} />
    </View>
  );
}

function Calendar({ days, start, end, onPick }: { days: AdCalendarDay[]; start: string; end: string; onPick: (date: string) => void }) {
  const months = useMemo(() => {
    const grouped = new Map<string, AdCalendarDay[]>();
    for (const day of days) {
      const key = day.date.slice(0, 7);
      grouped.set(key, [...(grouped.get(key) ?? []), day]);
    }
    return [...grouped.entries()];
  }, [days]);
  const startIndex = Math.max(0, months.findIndex(([month]) => month === (start || days[0]?.date || '').slice(0, 7)));
  const [page, setPage] = useState(startIndex);
  const at = Math.min(page, Math.max(months.length - 1, 0));
  const [month, entries] = months[at] ?? ['', []];
  if (!entries.length) return null;
  const pad = new Date(`${entries[0].date}T00:00:00Z`).getUTCDay();
  const cells: Array<AdCalendarDay | null> = [...Array.from({ length: pad }, () => null), ...entries];
  while (cells.length % 7) cells.push(null);
  const rows: Array<Array<AdCalendarDay | null>> = [];
  for (let index = 0; index < cells.length; index += 7) rows.push(cells.slice(index, index + 7));
  return (
    <View style={styles.calendar}>
      <View style={styles.calNav}>
        <Pressable style={[styles.calBtn, at === 0 && styles.disabled]} disabled={at === 0} onPress={() => setPage(at - 1)} accessibilityLabel="前の月"><Text style={styles.calBtnText}>‹</Text></Pressable>
        <Text style={styles.calTitle}>{Number(month.slice(0, 4))}年{Number(month.slice(5))}月</Text>
        <Pressable style={[styles.calBtn, at >= months.length - 1 && styles.disabled]} disabled={at >= months.length - 1} onPress={() => setPage(at + 1)} accessibilityLabel="次の月"><Text style={styles.calBtnText}>›</Text></Pressable>
      </View>
      <View style={styles.calRow}>{WEEKDAYS.map((name, index) => <Text key={name} style={[styles.calWeek, index === 0 && styles.calSun, index === 6 && styles.calSat]}>{name}</Text>)}</View>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.calRow}>
          {row.map((day, index) => {
            if (!day) return <View key={`pad-${rowIndex}-${index}`} style={styles.cell} />;
            const inRange = !!start && day.date >= start && day.date <= end;
            const isStart = day.date === start;
            const full = day.remaining <= 0;
            return (
              <Pressable key={day.date} style={[styles.cell, styles.cellDay, full && styles.cellFull, inRange && styles.cellOn, isStart && styles.cellStart]} disabled={full} onPress={() => onPick(day.date)} accessibilityLabel={`${formatDay(day.date)}${full ? '・満枠' : `・残り${day.remaining}枠`}`}>
                <Text style={[styles.cellNum, inRange && styles.cellNumOn, isStart && styles.cellNumStart, full && styles.cellNumFull]}>{Number(day.date.slice(8))}</Text>
                <Text style={[styles.cellRemain, isStart && styles.cellNumStart, full && styles.cellNumFull]}>{full ? '満枠' : day.remaining <= 3 ? `残${day.remaining}` : ''}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={styles.legend}>
        <View style={[styles.legendSwatch, styles.cellStart]} />
        <Text style={styles.legendText}>掲載開始日</Text>
        <View style={[styles.legendSwatch, styles.cellOn]} />
        <Text style={styles.legendText}>掲載期間</Text>
        <View style={[styles.legendSwatch, styles.cellFull]} />
        <Text style={styles.legendText}>満枠</Text>
      </View>
    </View>
  );
}

function AdReport({ slot, days }: { slot: AdSlot; days: AdDay[] }) {
  const [table, setTable] = useState(false);
  if (!days.length) return <Text style={styles.note}>掲載開始日から、日ごとの実績を記録します。</Text>;
  const views = days.reduce((sum, day) => sum + day.views, 0);
  const clicks = days.reduce((sum, day) => sum + day.clicks, 0);
  const rate = views ? Math.round((clicks / views) * 1000) / 10 : 0;
  const best = days.reduce((top, day) => (day.views > top.views ? day : top), days[0]);
  const topViews = Math.max(1, ...days.map((day) => day.views));
  const topClicks = Math.max(1, ...days.map((day) => day.clicks));
  return (
    <View style={styles.report}>
      <Text style={styles.reportLead}>{views.toLocaleString('ja-JP')}人に表示され、{clicks.toLocaleString('ja-JP')}回クリックされました</Text>
      <Text style={styles.note}>掲載期間 {formatRange(slot.startDate, slot.endDate)}／集計 {days.length}日分</Text>
      <View style={styles.facts}>
        <Fact value={`${rate}%`} label="クリック率" />
        <Fact value={`${Math.round(views / days.length)}人`} label="1日あたりの平均表示数" />
        {best.views > 0 && <Fact value={formatDay(best.date)} label={`最も表示された日（${best.views}人）`} />}
      </View>
      {table ? (
        <View>
          <View style={styles.tableHead}><Text style={styles.tableCell}>日付</Text><Text style={styles.tableCell}>表示</Text><Text style={styles.tableCell}>クリック</Text></View>
          {[...days].reverse().map((day) => (
            <View key={day.date} style={styles.tableRow}>
              <Text style={styles.tableCell}>{formatDay(day.date)}</Text>
              <Text style={styles.tableCell}>{day.views.toLocaleString('ja-JP')}</Text>
              <Text style={styles.tableCell}>{day.clicks.toLocaleString('ja-JP')}</Text>
            </View>
          ))}
        </View>
      ) : (
        <>
          <Bars title="表示された人数" unit="人" color="#1478D6" values={days.map((day) => day.views)} top={topViews} labels={[formatDay(days[0].date), formatDay(days[days.length - 1].date)]} />
          <Bars title="クリック数" unit="回" color="#F4501E" values={days.map((day) => day.clicks)} top={topClicks} labels={[formatDay(days[0].date), formatDay(days[days.length - 1].date)]} />
        </>
      )}
      <Pressable onPress={() => setTable((value) => !value)}><Text style={styles.reportText}>{table ? 'グラフで表示' : '数値で表示'}</Text></Pressable>
    </View>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return <View style={styles.fact}><Text style={styles.factValue}>{value}</Text><Text style={styles.factLabel}>{label}</Text></View>;
}

function Bars({ title, unit, color, values, top, labels }: { title: string; unit: string; color: string; values: number[]; top: number; labels: [string, string] }) {
  return (
    <View style={styles.chart}>
      <View style={styles.chartHead}><Text style={styles.note}>{title}</Text><Text style={styles.chartTop}>{top.toLocaleString('ja-JP')}{unit}</Text></View>
      <View style={styles.bars}>{values.map((value, index) => <View key={index} style={[styles.bar, { height: value === 0 ? 0 : Math.max(2, (value / top) * 64), backgroundColor: color }]} />)}</View>
      <View style={styles.chartAxis}><Text style={styles.note}>{labels[0]}</Text><Text style={styles.note}>{labels[1]}</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { flex: 1, backgroundColor: 'rgba(15,32,69,0.53)' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '91%', paddingBottom: 8, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#fff', shadowColor: '#0A1E46', shadowOpacity: 0.22, shadowRadius: 30, shadowOffset: { width: 0, height: -22 }, elevation: 16 },
  top: { minHeight: 54, paddingTop: 14 },
  handle: { width: 42, height: 4, alignSelf: 'center', borderRadius: 99, backgroundColor: '#D9E0EA' },
  close: { position: 'absolute', top: 12, right: 16, width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: '#F0F4F9' },
  closeText: { color: '#718096', fontSize: 23, lineHeight: 26 },
  title: { paddingHorizontal: 20, color: AppColors.ink, fontSize: 25, fontWeight: '900' },
  lead: { paddingHorizontal: 20, paddingTop: 7, paddingBottom: 8, color: '#536176', fontSize: 13, lineHeight: 20 },
  body: { paddingHorizontal: 20, paddingBottom: 28, gap: 12 },
  cta: { minHeight: 72, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 15, backgroundColor: AppColors.accent },
  ctaTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  ctaNote: { marginTop: 4, color: 'rgba(255,255,255,0.88)', fontSize: 11, fontWeight: '800' },
  ctaGo: { width: 30, height: 30, borderRadius: 15, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.22)', color: '#fff', fontSize: 18, fontWeight: '900', textAlign: 'center', lineHeight: 30 },
  note: { color: '#62728A', fontSize: 12, lineHeight: 18, fontWeight: '700' },
  strong: { fontWeight: '900' },
  slot: { gap: 8, padding: 13, borderWidth: 1, borderColor: '#E8D6CD', borderRadius: 14, backgroundColor: '#fff' },
  slotPast: { borderColor: '#E2E7EF', backgroundColor: '#FBFCFE' },
  slotHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  slotRange: { flex: 1, color: '#0B4A9E', fontSize: 13, fontWeight: '900' },
  pill: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99, fontSize: 10, fontWeight: '900' },
  pillLive: { backgroundColor: '#E6F7EC', color: '#16794A' },
  pillTodo: { backgroundColor: '#FFF3EE', color: '#C93D0E' },
  pillSoon: { backgroundColor: '#E8F1FF', color: '#0F5FC4' },
  pillPast: { backgroundColor: '#EEF1F6', color: '#77859A' },
  pillStopped: { backgroundColor: '#FDE8E8', color: '#A52121' },
  slotFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  link: { flex: 1, color: '#3A4A63', fontSize: 12, fontWeight: '800' },
  editBtn: { minHeight: 38, paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#B9D4F3', borderRadius: 9, backgroundColor: '#fff' },
  editBtnText: { color: AppColors.blueDark, fontSize: 11, fontWeight: '900' },
  extendBtn: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#B9D4F3', borderRadius: 9, backgroundColor: '#F4F9FF' },
  extendBtnText: { color: AppColors.blueDark, fontSize: 13, fontWeight: '800' },
  extendMax: { color: '#0B4A9E', fontSize: 16, fontWeight: '900' },
  danger: { color: '#B42318', fontSize: 13, fontWeight: '800' },
  reportBtn: { alignSelf: 'flex-start' },
  reportText: { color: AppColors.blue, fontSize: 13, fontWeight: '800' },
  flow: { gap: 12 },
  steps: { flexDirection: 'row', justifyContent: 'space-between' },
  step: { alignItems: 'center', gap: 4, width: '24%' },
  stepNo: { width: 24, height: 24, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff', color: '#9AA6B8', fontSize: 12, fontWeight: '900', textAlign: 'center', lineHeight: 22 },
  stepNow: { borderColor: AppColors.accent, backgroundColor: AppColors.accent, color: '#fff' },
  stepDone: { borderColor: '#BFE0CB', backgroundColor: '#E6F7EC', color: '#16794A' },
  stepName: { color: '#9AA6B8', fontSize: 9, fontWeight: '800', textAlign: 'center' },
  stepNameNow: { color: AppColors.accentInk },
  stepNameDone: { color: '#5D7A6B' },
  stepTitle: { color: '#0B4A9E', fontSize: 16, fontWeight: '900' },
  place: { padding: 13, flexDirection: 'row', alignItems: 'flex-start', gap: 13, borderWidth: 1, borderColor: '#D7E0ED', borderRadius: 14, backgroundColor: '#fff' },
  placeOn: { padding: 12, borderWidth: 2, borderColor: '#1478D6', backgroundColor: '#F4F9FF' },
  placeTitle: { color: '#22324A', fontSize: 14, fontWeight: '900' },
  fitBox: { marginTop: 4, padding: 8, gap: 2, borderRadius: 8, backgroundColor: '#EEF5FD' },
  fitBoxOn: { backgroundColor: '#fff' },
  fitLabel: { color: '#1478D6', fontSize: 10, fontWeight: '900' },
  fit: { color: '#22324A', fontSize: 11, fontWeight: '700' },
  remain: { color: '#0B4A9E', fontSize: 16, fontWeight: '900' },
  remainBox: { marginTop: 6, paddingVertical: 10, paddingHorizontal: 12, gap: 6, borderRadius: 10, backgroundColor: '#EAF3FF' },
  remainFullBox: { backgroundColor: '#FDECEC' },
  remainMeter: { height: 6, overflow: 'hidden', borderRadius: 99, backgroundColor: '#D5E6F8' },
  remainMeterFill: { height: '100%', borderRadius: 99, backgroundColor: '#1478D6' },
  remainNote: { color: '#315FA4', fontSize: 12, fontWeight: '700' },
  remainFull: { color: '#B42318' },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  backBtn: { minHeight: 52, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 11, backgroundColor: '#fff' },
  backBtnText: { color: '#61708A', fontSize: 13, fontWeight: '800' },
  next: { minHeight: 52, paddingHorizontal: 16, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: AppColors.blue },
  nextText: { color: '#fff', fontSize: 13, fontWeight: '800', textAlign: 'center' },
  disabled: { opacity: 0.45 },
  field: { gap: 6 },
  fieldLabel: { color: '#34445D', fontSize: 12, fontWeight: '900' },
  multilineInput: { minHeight: 112, paddingVertical: 12, lineHeight: 21 },
  input: { minHeight: 50, paddingHorizontal: 13, borderWidth: 1, borderColor: '#CFD8E6', borderRadius: 11, backgroundColor: '#fff', color: AppColors.ink, fontSize: 14, fontWeight: '700' },
  imagePick: { minHeight: 50, paddingHorizontal: 13, justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#C9B3A8', borderRadius: 11, backgroundColor: '#FFFAF7' },
  imagePickText: { color: AppColors.accentInk, fontSize: 13, fontWeight: '800' },
  previewLabel: { color: '#7F8DA1', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  industryBox: { padding: 13, gap: 7, borderWidth: 1, borderColor: '#D7E0ED', borderRadius: 12, backgroundColor: '#F9FBFE' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D7E0ED' },
  tagOn: { borderColor: '#1478D6', backgroundColor: '#1478D6' },
  tagText: { color: '#243B5C', fontSize: 12, fontWeight: '800' },
  tagTextOn: { color: '#fff' },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayBtn: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 11, backgroundColor: '#fff' },
  dayBtnText: { color: AppColors.blueDark, fontSize: 22, fontWeight: '700' },
  dayCount: { color: AppColors.ink, fontSize: 22, fontWeight: '900' },
  check: { gap: 8 },
  checkRow: { padding: 11, gap: 3, borderRadius: 10, backgroundColor: '#F7F9FC' },
  checkLabel: { color: '#7F8DA1', fontSize: 11, fontWeight: '800' },
  checkValue: { color: AppColors.ink, fontSize: 14, fontWeight: '800' },
  checkNote: { color: '#62728A', fontSize: 11, fontWeight: '700' },
  confirm: { gap: 10 },
  confirmTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '900' },
  dangerBtn: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#B42318' },
  dangerBtnText: { color: '#fff', fontSize: 14, fontWeight: '900' },
  demo: { width: 60, padding: 4, gap: 3, borderWidth: 1.5, borderColor: '#C8D5E6', borderRadius: 7, backgroundColor: '#F7FAFD' },
  demoHeader: { height: 6, borderRadius: 2, backgroundColor: '#DDE5EF' },
  demoBanner: { height: 28, borderRadius: 3, justifyContent: 'flex-start' },
  demoCard: { height: 8, borderRadius: 2, backgroundColor: '#DDE5EF' },
  demoLine: { height: 7, borderRadius: 2, backgroundColor: '#DDE5EF', justifyContent: 'center' },
  demoHere: { backgroundColor: '#1478D6' },
  demoPr: { marginTop: 3, marginLeft: 4, color: '#fff', fontSize: 7, fontWeight: '900' },
  demoPrSmall: { marginLeft: 2, color: '#fff', fontSize: 5, fontWeight: '900' },
  demoNav: { height: 6, borderRadius: 2, backgroundColor: '#DDE5EF' },
  calendar: { gap: 8 },
  calNav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  calBtn: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 11, backgroundColor: '#fff' },
  calBtnText: { color: AppColors.blueDark, fontSize: 20 },
  calTitle: { flex: 1, color: '#0B4A9E', fontSize: 14, fontWeight: '900', textAlign: 'center' },
  calRow: { flexDirection: 'row' },
  calWeek: { flex: 1, color: '#9AA6B8', fontSize: 9, fontWeight: '800', textAlign: 'center' },
  calSun: { color: '#C2564F' },
  calSat: { color: '#4A6FA8' },
  cell: { flex: 1, minHeight: 46 },
  cellDay: { margin: 1.5, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E6EBF3', borderRadius: 10, backgroundColor: '#fff' },
  cellOn: { borderColor: '#FAC9B4', backgroundColor: '#FFF3EE' },
  cellStart: { borderColor: AppColors.accent, backgroundColor: AppColors.accent },
  cellFull: { borderStyle: 'dashed', backgroundColor: '#F5F7FA' },
  cellNum: { color: '#334660', fontSize: 14, fontWeight: '800' },
  cellNumOn: { color: AppColors.accentInk },
  cellNumStart: { color: '#fff' },
  cellNumFull: { color: '#B3BDCA' },
  cellRemain: { height: 10, color: '#C98A6A', fontSize: 8, fontWeight: '900' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendSwatch: { width: 11, height: 11, marginLeft: 6, borderRadius: 4 },
  legendText: { color: '#8B98AC', fontSize: 9, fontWeight: '700' },
  report: { gap: 8, paddingTop: 4 },
  reportLead: { color: AppColors.ink, fontSize: 14, fontWeight: '900' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fact: { minWidth: '30%', flexGrow: 1, padding: 8, borderWidth: 1, borderColor: '#E6EBF3', borderRadius: 11, backgroundColor: '#FBFCFE' },
  factValue: { color: '#0B4A9E', fontSize: 16, fontWeight: '900' },
  factLabel: { marginTop: 2, color: '#7F8DA1', fontSize: 10, fontWeight: '800' },
  chart: { gap: 4 },
  chartHead: { flexDirection: 'row', justifyContent: 'space-between' },
  chartTop: { color: AppColors.ink, fontSize: 12, fontWeight: '900' },
  bars: { height: 72, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, borderRadius: 2 },
  chartAxis: { flexDirection: 'row', justifyContent: 'space-between' },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#E6EBF3' },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F1F4F8' },
  tableCell: { flex: 1, paddingVertical: 6, color: '#334660', fontSize: 12, fontWeight: '700' },
});
