import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { PrimaryButton } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { apiBaseUrl, lineApi, type LineStatus } from '@/lib/api';

type LineSettingsProps = { status: LineStatus | null; onClose: () => void; onChanged: (status: LineStatus) => void };

export function MobileLineSettings({ status, onClose, onChanged }: LineSettingsProps) {
  const [notifyMessage, setNotifyMessage] = useState(status?.notifyMessage ?? false);
  const [notifyOffer, setNotifyOffer] = useState(status?.notifyOffer ?? false);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [grant, setGrant] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [awaitingBrowser, setAwaitingBrowser] = useState(false);
  const allowed = useRef(false);
  const inFlight = useRef(false);
  const shouldReload = useRef(false);
  const changed = !!status && (notifyMessage !== status.notifyMessage || notifyOffer !== status.notifyOffer);

  const apply = useCallback((next: LineStatus) => {
    onChanged(next);
    setNotifyMessage(next.notifyMessage);
    setNotifyOffer(next.notifyOffer);
  }, [onChanged]);

  const refresh = useCallback(async (fromBrowser = false) => {
    if (!allowed.current || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const next = await lineApi.load();
      if (!allowed.current) return;
      apply(next);
      shouldReload.current = false;
      setAwaitingBrowser(false);
      setFeedback(fromBrowser ? '現在の連携・通知設定を確認しました。下の状態をご確認ください。' : '最新の状態を表示しています。');
    } catch {
      if (allowed.current) setFeedback('現在の状態を確認できませんでした。「状態を確認する」からもう一度お試しください。');
    } finally {
      inFlight.current = false;
      if (allowed.current) setBusy(false);
    }
  }, [apply]);

  useEffect(() => {
    allowed.current = true;
    // Androidではブラウザを表示した時点で Promise が完了するため、アプリ復帰でも再取得する。
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && shouldReload.current) void refresh(true);
    });
    return () => { allowed.current = false; subscription.remove(); };
  }, [refresh]);

  async function openSettings(draft?: { message: boolean; offer: boolean }) {
    if (inFlight.current) return;
    inFlight.current = true;
    shouldReload.current = true;
    setAwaitingBrowser(true);
    setBusy(true);
    setFeedback('ブラウザで、アプリと同じ会員アカウントをお使いください。まだ設定は保存されていません。');
    let reloadNow = false;
    try {
      // URLには通知の選択だけを渡す。Webで表示する初期値であり、同意や本人確認には使わない。
      const path = draft ? `/settings/line?message=${draft.message ? '1' : '0'}&offer=${draft.offer ? '1' : '0'}` : '/settings/line';
      const result = await WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}${path}`);
      reloadNow = result.type !== 'opened';
    } catch {
      shouldReload.current = false;
      if (allowed.current) {
        setAwaitingBrowser(false);
        setFeedback('LINE設定のページを開けませんでした。もう一度お試しください。');
      }
    } finally {
      inFlight.current = false;
      if (allowed.current) {
        setBusy(false);
        if (reloadNow && shouldReload.current) void refresh(true);
      }
    }
  }

  async function stopNotices() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const next = await lineApi.stopNotices();
      if (!allowed.current) return;
      apply(next);
      setFeedback('LINE通知をすべて停止しました。');
    } catch (error) {
      if (allowed.current) setFeedback(error instanceof Error ? error.message : '通知の設定を保存できませんでした。');
    } finally {
      inFlight.current = false;
      if (allowed.current) setBusy(false);
    }
  }

  function saveNotices() {
    if (!changed || !status?.linked || !status.notificationsReady || !status.canEnable) return;
    // 通知の有効化をアプリの認証だけで許可しない。Webと同じLINEでの本人確認を使う。
    if (notifyMessage || notifyOffer) void openSettings({ message: notifyMessage, offer: notifyOffer });
    else void stopNotices();
  }

  async function runPrivacy(body: Parameters<typeof lineApi.privacy>[0]) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const result = await lineApi.privacy(body);
      if (!allowed.current) return;
      if (result.grant) setGrant(result.grant);
      if (result.sent) {
        setSent(true);
        setFeedback(result.message || '確認コードを送りました。');
      } else if (result.done) {
        setSent(false);
        setGrant('');
        setCode('');
        if (status) apply({ ...status, linked: false, notifyMessage: false, notifyOffer: false });
        setFeedback('LINE連携を解除しました。');
      } else if (result.pending) {
        setFeedback(result.message || 'LINE側の解除はまだ完了していません。');
      } else {
        setFeedback('手続きの結果を確認できませんでした。「状態を確認する」からもう一度お試しください。');
      }
    } catch (error) {
      if (allowed.current) setFeedback(error instanceof Error ? error.message : '操作できませんでした。');
    } finally {
      inFlight.current = false;
      if (allowed.current) setBusy(false);
    }
  }

  return (
    <BottomSheet title="LINE連携の設定" onClose={onClose} keyboard>
      <Text style={styles.status}>{status ? status.linked ? 'LINE連携済み' : 'LINEは未連携です' : 'LINEの連携状態を確認できていません'}</Text>
      {status?.linked && <Text style={styles.body}>保存済みの通知：メッセージ {status.notifyMessage ? 'オン' : 'オフ'}、オファー {status.notifyOffer ? 'オン' : 'オフ'}</Text>}
      {!!feedback && <Text style={styles.feedback} aria-live="polite">{feedback}</Text>}
      {status && !status.linked && status.enabled && status.canEnable && <>
        <Text style={styles.body}>同じ会員アカウントでブラウザにログインし、LINE情報の取扱いを確認してから連携します。</Text>
        <PrimaryButton label="LINEを連携する" onPress={() => void openSettings()} disabled={busy} />
      </>}
      {status && !status.linked && !status.enabled && <Text style={styles.body}>新しいLINE連携は準備中です。</Text>}
      {status && !status.linked && status.enabled && !status.canEnable && <Text style={styles.body}>現在の会員状態では、新しいLINE連携を開始できません。</Text>}
      {status?.linked && <>
        {status.notificationsReady && status.canEnable ? <>
          <Text style={styles.heading}>受け取るLINE通知</Text>
          <View style={styles.row}>
            <Text style={styles.toggleLabel}>メッセージ受信通知</Text>
            <Switch value={notifyMessage} onValueChange={setNotifyMessage} disabled={busy} accessibilityLabel="メッセージ受信通知" />
          </View>
          <View style={styles.row}>
            <Text style={styles.toggleLabel}>オファー通知</Text>
            <Switch value={notifyOffer} onValueChange={setNotifyOffer} disabled={busy} accessibilityLabel="オファー通知" />
          </View>
          {changed && <Text style={styles.body}>{notifyMessage || notifyOffer ? 'ブラウザで選択内容を確認し、LINEで本人確認して保存してください。ブラウザで再ログインした場合は、通知を選び直してください。' : '変更はまだ保存されていません。'}</Text>}
          <PrimaryButton label={notifyMessage || notifyOffer ? 'LINEで確認して保存する' : '通知の設定を保存する'} disabled={busy || !changed} onPress={saveNotices} />
        </> : <Text style={styles.body}>{status.notificationsReady ? '現在の会員状態では通知を新しく設定できません。' : 'LINE通知は準備中です。'}</Text>}
        <LineLink label="LINE通知をすべて停止" disabled={busy} onPress={() => void stopNotices()} />
        <Text style={styles.heading}>LINE連携を外す</Text>
        <Text style={styles.body}>連携を外すには、登録メールに届く6桁の確認コードが必要です。会員情報と投稿は残ります。</Text>
        {!sent ? <PrimaryButton label="確認コードをメールで送る" disabled={busy} onPress={() => void runPrivacy({ purpose: 'unlink', action: 'request', consent: true })} /> : <>
          <TextInput value={code} onChangeText={(value) => setCode(value.replace(/\D/g, ''))} editable={!busy}
            accessibilityLabel="6桁の確認コード" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} placeholder="6桁の確認コード" placeholderTextColor="#596A82" style={styles.code} />
          <PrimaryButton label="LINE連携を解除する" disabled={busy || !/^\d{6}$/.test(code)} onPress={() => void runPrivacy({ purpose: 'unlink', action: 'confirm', confirm: true, code })} />
          {!!grant && <LineLink label="解除の処理を再試行" disabled={busy} onPress={() => void runPrivacy({ purpose: 'unlink', action: 'retry', confirm: true, grant })} />}
        </>}
      </>}
      {(!status || awaitingBrowser) && <LineLink label="状態を確認する" disabled={busy} onPress={() => void refresh(awaitingBrowser)} />}
      <LineLink label="LINE連携・データの取扱いについて" disabled={busy} onPress={() => {
        void WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}/settings/line/about`).catch(() => {
          if (allowed.current) setFeedback('説明ページを開けませんでした。通信環境をご確認ください。');
        });
      }} />
    </BottomSheet>
  );
}

function LineLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={styles.link}><Text style={[styles.linkText, disabled && styles.disabled]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  status: { color: AppColors.ink, fontSize: 19, fontWeight: '900' },
  heading: { color: AppColors.ink, fontSize: 17, fontWeight: '800', marginTop: 6 },
  body: { color: '#3B526E', fontSize: 15, lineHeight: 23 },
  feedback: { color: AppColors.blueDark, backgroundColor: AppColors.paleBlue, padding: 10, borderRadius: 8, fontSize: 15, lineHeight: 23 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderColor: AppColors.line },
  toggleLabel: { flex: 1, color: AppColors.ink, fontSize: 16 },
  code: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: '#AFC0D0', borderRadius: 8, backgroundColor: AppColors.white, color: AppColors.ink, fontSize: 20, letterSpacing: 4 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: AppColors.blueDark, fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' },
  disabled: { color: AppColors.muted },
});
