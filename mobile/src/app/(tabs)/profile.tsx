import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { HomeRequestCard, RankCard } from '@/components/cards';
import { Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { rankNames, rankPerks, rankThresholds } from '@/constants/rank-perks';
import { apiBaseUrl, lineApi, type LineStatus } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { memberNoLabel, planLabel } from '@/lib/board-view';
import { hasRegisteredPushToken, registerForPushNotifications, unregisterPushNotifications } from '@/lib/notifications';

const tiles = [
  { key: 'offers', label: 'オファー', icon: 'mail-outline' as const, href: '/offers' },
  { key: 'posts', label: '自分の投稿', icon: 'documents-outline' as const, href: '/posts' },
  { key: 'plan', label: 'プラン', icon: 'ribbon-outline' as const, href: '/plan' },
  { key: 'profile', label: 'プロフィール', icon: 'person-outline' as const, href: '/profile-edit' },
  { key: 'feedback', label: 'ご意見', icon: 'chatbox-ellipses-outline' as const, href: '/feedback' },
];

export default function ProfileScreen() {
  const { user, signOut, deleteAccount } = useAuth();
  const board = useBoard();
  const stats = board.stats;
  const [line, setLine] = useState<LineStatus | 'error' | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const [perksOpen, setPerksOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [busy, setBusy] = useState(false);
  const favorites = board.favoriteIds.map((id) => board.requests.find((item) => item.id === id)).filter((item) => item != null);

  useEffect(() => {
    lineApi.load().then(setLine).catch(() => setLine('error'));
    hasRegisteredPushToken().then(setNotifications).catch(() => undefined);
  }, []);

  const level = stats?.level ?? 1;
  const rankStart = rankThresholds[Math.max(0, level - 1)] ?? 0;
  const progress = !stats || level >= rankThresholds.length ? 100 : Math.max(0, Math.min(100, ((stats.inviteCount - rankStart) / Math.max(1, stats.nextRankAt - rankStart)) * 100));
  const invitesLeft = stats ? Math.max(0, stats.nextRankAt - stats.inviteCount) : 0;
  const atTop = level >= rankNames.length;
  const received = board.threads.filter((thread) => thread.kind !== 'dm' && !thread.offer.mine).length;

  async function toggleNotifications(enabled: boolean) {
    setBusy(true);
    try {
      if (enabled) { await registerForPushNotifications(); setNotifications(true); }
      else { await unregisterPushNotifications(); setNotifications(false); }
    } catch (error) { Alert.alert('通知を設定できません', error instanceof Error ? error.message : '端末設定を確認してください。'); }
    finally { setBusy(false); }
  }

  function confirmDelete() {
    Alert.alert('アカウントを削除しますか？', 'プロフィール、投稿、オファー、登録した画像を削除します。元に戻せません。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '完全に削除', style: 'destructive', onPress: () => { setBusy(true); deleteAccount().catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')).finally(() => setBusy(false)); } },
    ]);
  }

  function openDashboard() {
    const href = board.dashboardHref;
    if (!href) return;
    const url = href.startsWith('http') ? href : `${apiBaseUrl || serviceUrl}${href}`;
    Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url).catch(() => Alert.alert('開けませんでした', '通信環境を確認してください。')));
  }

  const lineReady = line && line !== 'error' ? line : null;
  const showLine = line === 'error' || (lineReady && (lineReady.enabled || lineReady.linked));

  return (
    <Screen header>
      <View style={styles.heading}>
        <View><Text style={styles.eyebrow}>MY PAGE</Text><Text style={styles.title}>マイページ</Text></View>
        <Pressable style={styles.signOut} onPress={signOut} disabled={busy}><Text style={styles.signOutText}>{busy ? '…' : 'ログアウト'}</Text></Pressable>
      </View>
      {!!board.dashboardHref && (
        <Pressable style={styles.dashboard} onPress={openDashboard}>
          <Text style={styles.dashboardText}>管理ダッシュボード</Text>
          <Text style={styles.dashboardGo}>›</Text>
        </Pressable>
      )}
      {stats && <RankCard rank={stats.rank} memberNo={memberNoLabel(stats.memberNo)} name={stats.displayName || user?.displayName || ''} onPress={() => setPerksOpen(true)} />}
      {stats && (
        <Pressable style={styles.progress} onPress={() => setPerksOpen(true)}>
          <View style={styles.progressCopy}>
            <Text style={styles.progressTitle}>{atTop ? '最高ランクに到達' : `あと${invitesLeft}人の招待でランクアップ`}</Text>
            <Text style={styles.progressMeta}>参加した仲間 {stats.inviteCount}人・オファー {stats.introCount}件</Text>
          </View>
          <View style={styles.track}><View style={[styles.bar, { width: `${progress}%` }]} /></View>
        </Pressable>
      )}
      {showLine && <LineCard status={lineReady} failed={line === 'error'} open={lineOpen} onOpen={() => setLineOpen(true)} onClose={() => setLineOpen(false)} onChanged={(next) => setLine(next)} />}
      <Pressable style={styles.survey} onPress={() => router.push('/mail')}>
        <View style={styles.surveyMark}><Ionicons name="mail-outline" size={22} color="#fff" /></View>
        <View style={{ flex: 1 }}><Text style={styles.surveyTitle}>メール配信設定</Text><Text style={styles.surveyNote}>お知らせ・メルマガ、メッセージ、案件、オファーのメールを選べます</Text></View>
        <Text style={styles.surveyGo}>›</Text>
      </Pressable>
      <Pressable style={styles.survey} onPress={() => router.push('/keywords')}>
        <View style={styles.surveyMark}><Ionicons name="document-text-outline" size={22} color="#fff" /></View>
        <View style={{ flex: 1 }}><Text style={styles.surveyTitle}>こんな人を探しています</Text><Text style={styles.surveyNote}>探す目的を選んで、関連する案件のキーワードを登録できます</Text></View>
        <Text style={styles.surveyGo}>›</Text>
      </Pressable>
      <Pressable style={styles.invite} onPress={() => router.push('/invite')}>
        <View style={styles.inviteIcon}><Ionicons name="people-outline" size={22} color="#0F5FC4" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.inviteTitle}>仲間を招待する</Text>
          <Text style={styles.inviteNote}>{stats ? (atTop ? `参加した仲間 ${stats.inviteCount}人・最高ランクです` : `参加した仲間 ${stats.inviteCount}人・あと${invitesLeft}人で ${rankNames[level] ?? ''}`) : '招待リンクを読み込んでいます'}</Text>
        </View>
        <Text style={styles.surveyGo}>›</Text>
      </Pressable>
      <View style={styles.grid}>{tiles.map((tile) => (
        <Pressable key={tile.key} style={styles.tile} onPress={() => router.push(tile.href)}>
          <View style={styles.tileIcon}>
            <Ionicons name={tile.icon} size={22} color={AppColors.blueDark} />
            {tile.key === 'offers' && received > 0 && <Text style={styles.badge}>{received > 99 ? '99+' : received}</Text>}
          </View>
          <Text style={styles.tileTitle}>{tile.label}</Text>
          <Text style={styles.tileNote}>{tile.key === 'plan' && stats ? planLabel(stats.plan, stats.campaignPlan) : tile.key === 'offers' && board.threads.some((thread) => thread.offer.mine) ? '出したオファーあり' : ' '}</Text>
        </Pressable>
      ))}</View>
      {(board.preferences?.available || board.preferences?.enabled || board.preferenceError) && <View style={styles.card}>
        <Text style={styles.cardTitle}>最近見た案件・お気に入りの同期</Text>
        <Text style={styles.lead}>オンにすると案件一覧を会員アカウントに保存します。別端末で見られ、運営が問い合わせ対応で確認・訂正・削除できます。初回のみ、この端末の同じアカウントの一覧を取り込みます。</Text>
        {board.preferenceError ? <Text accessibilityLiveRegion="polite" style={styles.lead}>{board.preferenceError}</Text> : null}
        {(board.preferences?.available || board.preferences?.enabled) && <Pressable style={styles.lineAction} onPress={() => {
          const enabled = !board.preferences?.enabled;
          if (enabled && !board.preferences?.available) return;
          Alert.alert(enabled ? '案件の一覧を同期しますか？' : '同期をオフにしますか？',
            enabled ? '案件IDをサーバーに保存し、運営が確認・訂正・削除できるようになります。' : '同期した一覧をサーバーから削除します。古い一覧は端末に戻りません。',
            [{ text: 'キャンセル', style: 'cancel' }, { text: enabled ? '同意して同期する' : 'オフにする', onPress: () => void board.setPreferenceSync(enabled) }]);
        }}><Text style={styles.lineActionText}>{board.preferences?.enabled ? '同期をオフにする' : '同期をオンにする'}</Text></Pressable>}
      </View>}
      <View style={styles.favHead}><Text style={styles.sectionTitle}>お気に入りした案件</Text><Text style={styles.kicker}>{favorites.length ? `${favorites.length}件` : 'まだありません'}</Text></View>
      {favorites.length ? <View style={{ gap: 10 }}>{favorites.map((item) => <HomeRequestCard key={item.id} item={item} favorite onOpen={() => { void board.rememberView(item.id); router.push({ pathname: '/request/[id]', params: { id: item.id } }); }} onFavorite={() => board.toggleFavorite(item.id)} />)}</View> : <Text style={styles.lead}>カードのハートを押すと、ここにまとまります。</Text>}
      <Pressable style={styles.howto} onPress={() => Alert.alert('使い方', 'ホームでおすすめの案件を見ます。右上の「案件を探す」で、仕事を探すか人を探すかを選びます。気になる案件からオファーを送るか、プロフィールからメッセージを送れます。頼みたい仕事や、自社のサービスは「案件を投稿」から出せます。')}><Text style={styles.howtoText}>使い方をもう一度見る</Text></Pressable>
      <View style={styles.legal}>{[['/terms', '利用規約'], ['/privacy', 'プライバシーポリシー'], ['/support', 'サポート']].map(([path, label]) => <Pressable key={path} onPress={() => WebBrowser.openBrowserAsync(`${apiBaseUrl || serviceUrl}${path}`)}><Text style={styles.legalText}>{label}</Text></Pressable>)}</View>
      <View style={styles.card}>
        <View style={styles.setting}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>関連する案件の通知</Text><Text style={styles.lead}>プロフィールで選んだ業種の新着だけ知らせます。</Text></View><Switch value={notifications} onValueChange={toggleNotifications} disabled={busy} /></View>
      </View>
      <Text style={styles.account}>{user?.email}</Text>
      <Pressable onPress={confirmDelete} disabled={busy}><Text style={styles.delete}>アカウントを削除</Text></Pressable>
      {perksOpen && stats && <Perks level={stats.level} onClose={() => setPerksOpen(false)} />}
    </Screen>
  );
}

function LineCard({ status, failed, open, onOpen, onClose, onChanged }: { status: LineStatus | null; failed: boolean; open: boolean; onOpen: () => void; onClose: () => void; onChanged: (next: LineStatus) => void }) {
  const badge = failed ? '確認できません' : status?.linked ? '連携済み' : '未連携';
  const description = failed ? '連携の状態を確認できません。通信を確認して、設定画面を開いてください。'
    : status?.linked ? 'LINEと連携済みです。ログインと、連携を外す手続きはこちらです。'
    : '今の会員登録はそのままに、LINEからログインできるようにします。';
  const label = status?.linked ? '連携の確認・解除' : 'LINE連携の設定を見る';
  return (
    <View style={styles.line}>
      <View style={styles.lineHead}><Text style={styles.lineTitle}>LINE連携</Text><Text style={styles.lineBadge}>{badge}</Text></View>
      <Text style={styles.lead}>{description}</Text>
      <Pressable style={styles.lineAction} onPress={onOpen}><Text style={styles.lineActionText}>{label} ›</Text></Pressable>
      <Text style={styles.lineNote}>このボタンだけでは、連携やお知らせは始まりません。</Text>
      {open && <LineSheet status={status} onClose={onClose} onChanged={onChanged} />}
    </View>
  );
}

function LineSheet({ status, onClose, onChanged }: { status: LineStatus | null; onClose: () => void; onChanged: (next: LineStatus) => void }) {
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [grant, setGrant] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(body: Parameters<typeof lineApi.privacy>[0]) {
    setBusy(true);
    try {
      const result = await lineApi.privacy(body);
      if (result.grant) setGrant(result.grant);
      if (result.sent) { setSent(true); setMessage(result.message || '確認コードを送りました。'); }
      if (result.done) {
        const next = await lineApi.load();
        onChanged(next);
        setMessage('LINE連携を解除しました。');
        setSent(false);
      } else if (result.pending) setMessage(result.message || 'LINE側の解除はまだ完了していません。');
    } catch (error) { setMessage(error instanceof Error ? error.message : '操作できませんでした。'); }
    finally { setBusy(false); }
  }
  return (
    <View style={styles.lineSheet}>
      {status?.linked && <Pressable onPress={() => lineApi.stopNotices().then(onChanged).catch((error) => setMessage(error instanceof Error ? error.message : ''))}><Text style={styles.more}>LINEのお知らせを止める</Text></Pressable>}
      {status?.linked && <>
        <Text style={styles.lead}>連携を外すには、登録メールに届く6桁の確認コードが必要です。会員情報と投稿は残ります。</Text>
        {!sent ? <Pressable style={styles.lineAction} disabled={busy} onPress={() => run({ purpose: 'unlink', action: 'request', consent: true })}><Text style={styles.lineActionText}>確認コードをメールで送る</Text></Pressable> : <>
          <TextInput value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="6桁の確認コード" placeholderTextColor="#8A97AB" style={styles.code} />
          <Pressable style={styles.lineAction} disabled={busy || !/^\d{6}$/.test(code)} onPress={() => run({ purpose: 'unlink', action: 'confirm', confirm: true, code })}><Text style={styles.lineActionText}>LINE連携を解除する</Text></Pressable>
          {!!grant && <Pressable disabled={busy} onPress={() => run({ purpose: 'unlink', action: 'retry', confirm: true, grant })}><Text style={styles.more}>解除の処理を再試行</Text></Pressable>}
        </>}
      </>}
      {!!message && <Text style={styles.lead}>{message}</Text>}
      <Pressable onPress={onClose}><Text style={styles.more}>閉じる</Text></Pressable>
    </View>
  );
}

function Perks({ level, onClose }: { level: number; onClose: () => void }) {
  const [open, setOpen] = useState('');
  const perk = rankPerks.find((item) => item.key === open);
  return (
    <View style={styles.perks}>
      <View style={styles.heading}><Text style={styles.title}>ランクの特典</Text><Pressable onPress={onClose}><Text style={styles.more}>閉じる</Text></Pressable></View>
      <Text style={styles.lead}>招待して参加した仲間の人数でランクが上がります。下がることはありません。</Text>
      {rankNames.map((name, index) => (
        <View key={name} style={[styles.rankRow, level === index + 1 && styles.rankRowOn]}>
          <Text style={styles.rankName}>{name}{level === index + 1 ? '　いま' : ''}</Text>
          <Text style={styles.lead}>{index === 0 ? '登録したときから' : `招待 ${rankThresholds[index]}人から`}</Text>
          {rankPerks.filter((item) => item.minLevel === index + 1).map((item) => (
            <Pressable key={item.key} onPress={() => setOpen(item.key)}><Text style={[styles.perkLine, level < item.minLevel && styles.perkOff]}>{level >= item.minLevel ? '解放' : 'これから'}　{item.label}</Text></Pressable>
          ))}
        </View>
      ))}
      {perk && <View style={styles.perkDetail}><Text style={styles.cardTitle}>{perk.label}</Text><Text style={styles.lead}>{perk.detail}</Text><Text style={styles.lead}>{level >= perk.minLevel ? 'このランクで解放されています。' : `${rankNames[perk.minLevel - 1]}（招待${rankThresholds[perk.minLevel - 1]}人）で解放されます。`}</Text></View>}
      <Text style={styles.kicker}>招待リンクから会員登録した方が対象です。リンクを送るだけでは人数に含まれません。</Text>
      <Text style={styles.kicker}>特典の内容は、予告なく変更または終了することがあります。ランクは招待して参加した仲間の人数で決まり、下がることはありません。</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: AppColors.blue, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: AppColors.ink, fontSize: 26, fontWeight: '900' },
  signOut: { minHeight: 40, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 999, backgroundColor: '#fff' },
  signOutText: { color: '#596A82', fontSize: 12, fontWeight: '800' },
  dashboard: { minHeight: 48, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: '#D4E2F2', borderRadius: 12, backgroundColor: '#EDF5FF' },
  dashboardText: { color: '#174F8B', fontSize: 14, fontWeight: '800' },
  dashboardGo: { color: '#174F8B', fontSize: 20, fontWeight: '900' },
  progress: { padding: 14, gap: 8, borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  progressCopy: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  progressTitle: { flex: 1, color: AppColors.ink, fontSize: 13, fontWeight: '900' },
  progressMeta: { color: AppColors.muted, fontSize: 10, fontWeight: '900' },
  track: { height: 7, overflow: 'hidden', borderRadius: 99, backgroundColor: '#E2E9F4' },
  bar: { height: '100%', borderRadius: 99, backgroundColor: AppColors.accent },
  survey: { padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#AED4FF', borderRadius: 16, backgroundColor: '#EAF5FF' },
  surveyMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#0F6FCE' },
  surveyTitle: { color: AppColors.ink, fontSize: 14, fontWeight: '900' },
  surveyNote: { marginTop: 3, color: '#4D6E94', fontSize: 11, fontWeight: '800', lineHeight: 16 },
  surveyGo: { color: '#0F6FCE', fontSize: 22, fontWeight: '900' },
  invite: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#CFE0F7', borderRadius: 16, backgroundColor: '#F4F8FF' },
  inviteIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#DBEAFE' },
  inviteTitle: { color: '#0B3F86', fontSize: 14, fontWeight: '900' },
  inviteNote: { marginTop: 3, color: '#5B7A9E', fontSize: 11, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '31%', minHeight: 104, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: '#E0E6EF', borderRadius: 16, backgroundColor: '#fff' },
  tileIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: '#EEF5FF' },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 19, height: 19, paddingHorizontal: 5, overflow: 'hidden', borderRadius: 10, backgroundColor: AppColors.accent, color: '#fff', fontSize: 10, fontWeight: '900', textAlign: 'center', lineHeight: 19 },
  tileTitle: { color: AppColors.ink, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  tileNote: { color: '#93A0B3', fontSize: 9, fontWeight: '700' },
  favHead: { gap: 2 },
  sectionTitle: { color: '#1C2B45', fontSize: 19, fontWeight: '900' },
  kicker: { color: '#8A97AA', fontSize: 11, fontWeight: '700', lineHeight: 18 },
  lead: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
  howto: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CFDCEE', borderRadius: 12, backgroundColor: '#F2F7FE' },
  howtoText: { color: AppColors.blue, fontSize: 13, fontWeight: '800' },
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legalText: { color: '#5C6B82', fontSize: 13 },
  card: { padding: 14, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  cardTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  account: { color: AppColors.muted, fontSize: 12 },
  delete: { color: '#9B3B2F', fontSize: 14, fontWeight: '700' },
  line: { padding: 16, gap: 8, borderWidth: 1, borderColor: '#C5D7EE', borderRadius: 8, backgroundColor: '#F7FBFF' },
  lineHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lineTitle: { color: '#172A4D', fontSize: 18, fontWeight: '800' },
  lineBadge: { color: '#0F5FC4', fontSize: 15, fontWeight: '700' },
  lineAction: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#0F5FC4' },
  lineActionText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  lineNote: { color: '#526780', fontSize: 13, lineHeight: 20 },
  lineSheet: { gap: 8, marginTop: 6 },
  more: { color: AppColors.blue, fontSize: 14, fontWeight: '800' },
  code: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: '#AFC0D0', borderRadius: 8, backgroundColor: '#fff', color: AppColors.ink, fontSize: 20, letterSpacing: 4 },
  perks: { padding: 14, gap: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 16, backgroundColor: '#fff' },
  rankRow: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F7F9FC' },
  rankRowOn: { backgroundColor: '#EAF3FF' },
  rankName: { color: AppColors.ink, fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  perkLine: { color: AppColors.ink, fontSize: 13, fontWeight: '700' },
  perkOff: { color: '#8A97AA' },
  perkDetail: { padding: 12, gap: 6, borderRadius: 12, backgroundColor: '#FFF8F2' },
});
