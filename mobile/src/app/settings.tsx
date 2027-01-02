import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { MobileLineSettings } from '@/components/mobile-line-settings';
import { TutorialModal } from '@/components/tutorial-modal';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { apiBaseUrl, lineApi, type LineStatus } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { followNoticeApi, type FollowInbox } from '@/lib/follow-notifications';
import { planLabel } from '@/lib/board-view';
import { hasRegisteredPushToken, hasPendingPushRemoval, retryPendingPushRemoval, registerForPushNotifications, unregisterPushNotifications } from '@/lib/notifications';

type Icon = ComponentProps<typeof Ionicons>['name'];

function SettingsRow({ title, description, icon, onPress, disabled }: { title: string; description?: string; icon: Icon; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable style={[styles.row, disabled && styles.disabled]} disabled={disabled} accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
      <View style={styles.mark}><Ionicons name={icon} size={20} color={AppColors.blueDark} /></View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {description ? <Text style={styles.lead}>{description}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={AppColors.blueDark} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { user, membership, loading, signOut, deleteAccount } = useAuth();
  const board = useBoard();
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [line, setLine] = useState<LineStatus | 'error' | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const [followSettings,setFollowSettings]=useState<FollowInbox|null>(null);
  const [followError,setFollowError]=useState(false);
  const [followBusy,setFollowBusy]=useState(false);
  const [notifications, setNotifications] = useState<boolean | null>(null);
  const [pushReadError, setPushReadError] = useState(false);
  const [pushPending, setPushPending] = useState(false);
  const [busy, setBusy] = useState<'push' | 'logout' | 'delete' | null>(null);

  useEffect(() => {
    if (loading || !user || membership?.canUseApp === false) return;
    let active = true;
    retryPendingPushRemoval(user.userId).catch(() => undefined).then(async () => {
      const [enabled, pending] = await Promise.all([hasRegisteredPushToken(user.userId), hasPendingPushRemoval(user.userId)]);
      if (active) { setNotifications(enabled); setPushPending(pending); }
    })
      .catch(() => { if (active) setPushReadError(true); });
    followNoticeApi.load().then(v=>{if(active)setFollowSettings(v)}).catch(()=>{if(active)setFollowError(true)});
    lineApi.load().then((value) => { if (active) setLine(value); }).catch(() => { if (active) setLine('error'); });
    return () => { active = false; };
  }, [loading, membership?.canUseApp, user]);

  async function changeFollowSetting(key:'requests'|'blogs',on:boolean){
    if(!followSettings)return;setFollowBusy(true);setFollowError(false);
    try{setFollowSettings(await followNoticeApi.change({action:'preferences',requests:key==='requests'?on:followSettings.requests,blogs:key==='blogs'?on:followSettings.blogs}));}catch{setFollowError(true);}finally{setFollowBusy(false);}
  }
  async function toggleNotifications(enabled: boolean) {
    if (!user) return;
    setBusy('push');
    try {
      if (enabled) await registerForPushNotifications(user.userId);
      else await unregisterPushNotifications(user.userId);
      setNotifications(enabled);
    } catch (error) {
      Alert.alert('通知を設定できません', error instanceof Error ? error.message : '端末設定を確認してください。');
    } finally {
      try { setNotifications(await hasRegisteredPushToken(user.userId)); setPushPending(await hasPendingPushRemoval(user.userId)); } catch { setPushReadError(true); }
      setBusy(null);
    }
  }

  async function handleSignOut() {
    setBusy('logout');
    try {
      await signOut();
    } catch (error) {
      Alert.alert('ログアウトできませんでした', error instanceof Error ? error.message : 'もう一度お試しください。');
    } finally { setBusy(null); }
  }

  function confirmDelete() {
    Alert.alert('アカウント削除を依頼しますか？', 'すぐに消せる場合は削除します。ほかの会員とのやり取りや請求の記録がある場合は、依頼を受け付けて運営が確認します。元に戻せません。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除を依頼する', style: 'destructive', onPress: () => {
        setBusy('delete');
        void deleteAccount().then((result) => Alert.alert(result.pending ? '削除の依頼を受け付けました' : '削除しました', result.message)).catch((error: unknown) => {
          Alert.alert('削除できませんでした', error instanceof Error ? error.message : 'もう一度お試しください。');
        }).finally(() => setBusy(null));
      } },
    ]);
  }

  function changeSync() {
    const enabled = !board.preferences?.enabled;
    if (enabled && !board.preferences?.available) return;
    Alert.alert(enabled ? '案件の一覧を同期しますか？' : '同期をオフにしますか？',
      enabled ? '案件IDをサーバーに保存し、運営が確認・訂正・削除できるようになります。' : '同期した一覧をサーバーから削除します。古い一覧は端末に戻りません。',
      [{ text: 'キャンセル', style: 'cancel' }, { text: enabled ? '同意して同期する' : 'オフにする', onPress: () => void board.setPreferenceSync(enabled) }]);
  }

  function openLegal(path: string) {
    void WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}${path}`)
      .catch(() => Alert.alert('開けませんでした', '通信環境を確認してください。'));
  }

  if (loading || !user || membership?.canUseApp === false) return <Screen><ActivityIndicator color={AppColors.blue} /></Screen>;

  const lineReady = line && line !== 'error' ? line : null;

  return (
    <Screen>
      <BackBar title="設定" onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')} />
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>会員情報</Text><SettingsRow title="会員機能・その他" description="ステータス・広告管理・招待・お気に入り" icon="grid-outline" onPress={()=>router.push('/account')}/>
        <SettingsRow title="プロフィールを編集" icon="color-palette-outline" onPress={()=>router.push('/profile-design')}/>
        <SettingsRow title="基本情報を編集" icon="person-outline" onPress={() => router.push('/profile-edit')} />
        <SettingsRow title="プラン" description={board.stats ? planLabel(board.stats.plan, board.stats.campaignPlan) : undefined} icon="ribbon-outline" onPress={() => router.push('/plan')} />
        <SettingsRow title="仲間を招待する" icon="people-outline" onPress={() => router.push('/invite')} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>通知・アプリ</Text><SettingsRow title="通知" description={`フォロー中の会員の新着投稿${followSettings?.unread?`・未読 ${followSettings.unread}件`: ''}`} icon="notifications-outline" onPress={()=>router.push('/notifications')}/>
        <SettingsRow title="メール配信設定" description="お知らせ、メッセージ、案件、オファーのメール" icon="mail-outline" onPress={() => router.push('/mail')} />
        {line !== null && <SettingsRow title="LINE連携" description={line === 'error' ? '連携の状態を確認できません。' : line.linked ? '連携済みです。通知の確認と解除ができます。' : '連携の条件を確認できます。'} icon="chatbubble-ellipses-outline" onPress={() => setLineOpen(true)} />}
        <View style={styles.row}>
          <View style={styles.mark}><Ionicons name="notifications-outline" size={20} color={AppColors.blueDark} /></View>
          <View style={styles.copy}>
            <Text style={styles.title}>この端末のプッシュ通知</Text>
            <Text style={styles.lead}>{pushReadError ? '端末の通知設定を読み込めませんでした。' : pushPending ? '通知の解除を再試行してください。端末設定でも通知を停止できます。' : '関連する案件とフォロー中の新着投稿を端末にお知らせします。'}</Text>
          </View>
          {pushPending && <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => { void toggleNotifications(false); }}><Text style={styles.lead}>解除を再試行</Text></Pressable>}
          <Switch value={notifications === true} onValueChange={toggleNotifications} disabled={notifications === null || busy !== null} accessibilityLabel="この端末のプッシュ通知" />
        </View>
        <Text style={styles.sectionTitle}>フォロー中の会員からの通知</Text>
        {(['requests','blogs'] as const).map(key=><View key={key} style={styles.row}><View style={styles.mark}><Ionicons name={key==='requests'?'document-text-outline':'newspaper-outline'} size={20} color={AppColors.blueDark}/></View><View style={styles.copy}><Text style={styles.title}>{key==='requests'?'新着案件':'新着ブログ'}</Text><Text style={styles.lead}>新しい投稿だけお知らせします。</Text></View><Switch accessibilityLabel={key==='requests'?'フォロー中の新着案件':'フォロー中の新着ブログ'} value={!!followSettings?.[key]} onValueChange={on=>void changeFollowSetting(key,on)} disabled={!followSettings||followBusy}/></View>)}
        {followError&&<Pressable onPress={()=>void followNoticeApi.load().then(v=>{setFollowSettings(v);setFollowError(false)}).catch(()=>setFollowError(true))}><Text style={styles.lead}>通知設定の読み込み・更新に失敗しました。再読み込み</Text></Pressable>}
        {(board.preferences?.available || board.preferences?.enabled || board.preferenceError) ? (
          <View style={styles.section}>
            {(board.preferences?.available || board.preferences?.enabled) ? <SettingsRow
              title="最近見た案件・お気に入りの同期"
              description={board.preferences?.enabled ? 'オン：案件一覧を別端末でも表示できます。' : 'オフ：オンにすると案件一覧を会員アカウントに保存します。'}
              icon="sync-outline" onPress={changeSync}
            /> : null}
            {board.preferenceError ? <Text accessibilityLiveRegion="polite" style={styles.lead}>{board.preferenceError}</Text> : null}
          </View>
        ) : null}
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>ヘルプ</Text>
        <SettingsRow title="使い方をもう一度見る" icon="help-circle-outline" onPress={() => setTutorialOpen(true)} />
        <SettingsRow title="ご意見" icon="chatbox-ellipses-outline" onPress={() => router.push('/feedback')} />
        <SettingsRow title="ブロックした会員を見る" icon="hand-left-outline" onPress={() => router.push('/blocks')} />
        <View style={styles.legal}>
          {([['/terms', '利用規約'], ['/privacy', 'プライバシーポリシー'], ['/support', 'サポート']] as const).map(([path, label]) => (
            <Pressable key={path} accessibilityRole="link" style={styles.legalLink} onPress={() => openLegal(path)}><Text style={styles.legalText}>{label}</Text></Pressable>
          ))}
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>アカウント</Text>
        {user?.email ? <Text style={styles.lead}>{user.email}</Text> : null}
        <SettingsRow title={busy === 'logout' ? 'ログアウト中…' : 'ログアウト'} icon="log-out-outline" disabled={busy !== null} onPress={() => void handleSignOut()} />
        <Pressable accessibilityRole="button" style={styles.deleteButton} onPress={confirmDelete} disabled={busy !== null}>
          <Text style={styles.deleteText}>アカウント削除を依頼する</Text>
        </Pressable>
      </View>
      {lineOpen && <MobileLineSettings status={lineReady} onClose={() => setLineOpen(false)} onChanged={setLine} />}
      {tutorialOpen ? <TutorialModal onClose={() => setTutorialOpen(false)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 7 },
  sectionTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '900', marginTop: 4 },
  row: { minHeight: 56, paddingHorizontal: 11, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  mark: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#EEF5FF', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 2 },
  title: { color: AppColors.ink, fontSize: 15, fontWeight: '800' },
  lead: { color: '#526780', fontSize: 13, lineHeight: 19 },
  legal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  legalLink: { minHeight: 44, justifyContent: 'center' },
  legalText: { color: AppColors.blueDark, fontSize: 13 },
  disabled: { opacity: 0.65 },
  deleteButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  deleteText: { color: '#9B3B2F', fontSize: 14, fontWeight: '700' },
});
