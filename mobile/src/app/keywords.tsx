import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, BackBar, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { MobileIndustryPicker } from '@/components/mobile-industry-picker';
import { AppColors } from '@/constants/app';
import { keywordApi, surveyApi, type MatchingSurvey } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { shortDate } from '@/lib/board-view';
import { consultationIndustryLimit, consultationInput, consultationStatus, toggleIndustry } from '@/lib/consultation-view';

type History = { surveys: MatchingSurvey[]; loading: boolean; error: string };
type Feedback = { text: string; error?: boolean };

export default function KeywordsScreen() {
  const { user, loading } = useAuth();
  // アカウント切り替え時に前の会員の相談履歴や下書きを残さない。
  if (user) return <KeywordsContent key={user.userId} />;
  return <Screen><BackBar title="こんな人を探しています" /><Text>{loading ? '読み込んでいます…' : 'ログインしてご利用ください。'}</Text></Screen>;
}

function KeywordsContent() {
  const board = useBoard();
  const keywordText = `${board.keywords.collaboration.join('、')}\n${board.keywords.customer.join('、')}`;
  const [seenKeywords, setSeenKeywords] = useState(keywordText);
  const [collaboration, setCollaboration] = useState(board.keywords.collaboration.join('、'));
  const [customer, setCustomer] = useState(board.keywords.customer.join('、'));
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [busy, setBusy] = useState<'save' | 'send' | 'close' | null>(null);
  const writing = useRef(false);
  const [keywordFeedback, setKeywordFeedback] = useState<Feedback | null>(null);
  const [consultationFeedback, setConsultationFeedback] = useState<Feedback | null>(null);
  const [closeFeedback, setCloseFeedback] = useState<Feedback | null>(null);
  const [closeTarget, setCloseTarget] = useState<string | null>(null);
  const [history, setHistory] = useState<History>({ surveys: [], loading: true, error: '' });
  const historyRequest = useRef(0);
  const focused = useRef(false);
  if (keywordText !== seenKeywords) {
    setSeenKeywords(keywordText);
    setCollaboration(board.keywords.collaboration.join('、'));
    setCustomer(board.keywords.customer.join('、'));
  }

  const loadHistory = useCallback(async () => {
    if (!focused.current) return;
    const id = ++historyRequest.current;
    setHistory((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const response = await surveyApi.list();
      if (id === historyRequest.current) setHistory({ surveys: response.surveys, loading: false, error: '' });
    } catch {
      if (id === historyRequest.current) setHistory((previous) => ({ ...previous, loading: false, error: '相談履歴を読み込めませんでした。' }));
    }
  }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    // 画面を開くたびに運営からの最新の回答を取り直す。
    const timer = setTimeout(() => { void loadHistory(); }, 0);
    return () => { focused.current = false; ++historyRequest.current; clearTimeout(timer); };
  }, [loadHistory]));

  function beginWrite(operation: NonNullable<typeof busy>) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(operation);
    return true;
  }
  function endWrite() {
    writing.current = false;
    setBusy(null);
  }

  async function save() {
    if (!beginWrite('save')) return;
    setKeywordFeedback(null);
    try {
      const saved = await keywordApi.save({ collaboration, customer });
      if (!focused.current) return;
      board.replaceKeywords(saved.keywords);
      setKeywordFeedback({ text: '保存しました。おすすめの案件に反映されます。' });
    } catch (error) {
      setKeywordFeedback({ error: true, text: error instanceof Error ? error.message : 'キーワードを保存できませんでした。' });
    } finally { endWrite(); }
  }

  async function consult() {
    const result = consultationInput(title, industries, details);
    if (!result.ok) {
      setConsultationFeedback({ text: result.error, error: true });
      return;
    }
    if (!beginWrite('send')) return;
    setConsultationFeedback(null);
    try {
      await surveyApi.send(result.payload);
      setTitle(''); setIndustries([]); setDetails('');
      setConsultationFeedback({ text: '運営に送りました。掲示板には公開されません。' });
      await loadHistory();
    } catch (error) {
      setConsultationFeedback({ error: true, text: error instanceof Error ? error.message : '相談を送れませんでした。' });
    } finally { endWrite(); }
  }

  async function closeSurvey(id: string) {
    if (!beginWrite('close')) return;
    setCloseFeedback(null);
    try {
      await surveyApi.close(id);
      // 読み込みに失敗しても、終了した相談をもう一度操作させない。
      setHistory((previous) => ({ ...previous, surveys: previous.surveys.map((survey) => survey.id === id ? { ...survey, status: 'closed' } : survey) }));
      setCloseTarget(null);
      setCloseFeedback({ text: '相談を終了しました。' });
      await loadHistory();
    } catch (error) {
      setCloseFeedback({ error: true, text: error instanceof Error ? error.message : '相談を終了できませんでした。' });
    } finally { endWrite(); }
  }

  return (
    <Screen>
      <BackBar title="こんな人を探しています" />
      <Text style={styles.lead}>探す目的を選んで、関連する案件のキーワードを自由に登録できます。読点で区切ると、複数登録できます。</Text>
      <TextField label="協業する企業を探す" value={collaboration} onChangeText={setCollaboration} placeholder="例：内装、店舗デザイン" multiline />
      <TextField label="お客様を探す" value={customer} onChangeText={setCustomer} placeholder="例：福祉、採用" multiline />
      <PrimaryButton label={busy === 'save' ? '保存しています…' : 'キーワードを保存する'} onPress={save} disabled={!!busy} />
      <FeedbackText feedback={keywordFeedback} />
      <Text style={styles.section} accessibilityRole="header">運営に紹介を相談する</Text>
      <Text style={styles.lead}>回答は掲示板には公開されません。運営が確認し、ご紹介に必要な内容だけを候補の方へお伝えします。</Text>
      <TextField label="どんな人・仕事を探していますか？" value={title} onChangeText={(value) => setTitle(value.slice(0, 120))} placeholder="例：店舗のホームページを作れる方" />
      <MobileIndustryPicker label="探している業種（1〜3個）" selected={industries} limit={consultationIndustryLimit} onToggle={(value) => setIndustries((current) => toggleIndustry(current, value, consultationIndustryLimit))} />
      <TextField label="もう少し詳しく（任意・800文字まで）" value={details} onChangeText={(value) => setDetails(value.slice(0, 800))} placeholder="例：時期、場所、相談したいこと" multiline />
      <PrimaryButton label={busy === 'send' ? '送っています…' : '運営に相談する'} onPress={consult} disabled={!!busy || industries.length === 0} />
      <FeedbackText feedback={consultationFeedback} />

      <Text style={styles.section} accessibilityRole="header">これまでの回答</Text>
      {!!history.error && <View style={styles.group}>
        <FeedbackText feedback={{ text: history.error, error: true }} />
        <Action label="もう一度読み込む" onPress={loadHistory} />
      </View>}
      {history.loading && <Text style={styles.lead}>相談履歴を読み込んでいます…</Text>}
      {!history.error && !history.loading && !history.surveys.length && <Text style={styles.lead}>まだ相談はありません。</Text>}
      <FeedbackText feedback={closeFeedback} />
      {history.surveys.map((survey) => (
        <View key={survey.id} style={styles.survey}>
          <Text style={styles.lead}>{[shortDate(survey.createdAt), consultationStatus(survey.status, survey.introductions.length)].filter(Boolean).join('　')}</Text>
          <Text style={styles.title} accessibilityRole="header">{survey.title}</Text>
          {!!survey.industryTags.length && <Text style={styles.lead}>{survey.industryTags.join('、')}</Text>}
          {!!survey.details && <Text style={styles.body}>{survey.details}</Text>}
          {!!survey.introductions.length && <View style={styles.group}>
            <Text style={styles.title}>ご紹介した会員</Text>
            {survey.introductions.map((member) => (
              <Pressable key={member.id} style={styles.member} accessibilityRole="button" onPress={() => router.push({ pathname: '/member/[id]', params: { id: member.memberId } })}>
                <Avatar path={member.avatarUrl} name={member.displayName} size={44} />
                <View style={styles.memberText}>
                  <Text style={styles.title}>{member.displayName}</Text>
                  <Text style={styles.lead}>{[member.company, ...member.industries].filter(Boolean).join(' · ')}</Text>
                  {!!member.note && <Text style={styles.body}>{member.note}</Text>}
                  <Text style={styles.link}>プロフィールを見る</Text>
                </View>
              </Pressable>
            ))}
            <Text style={styles.lead}>プロフィールからメッセージを送れます。</Text>
          </View>}
          {survey.status !== 'closed' && (closeTarget === survey.id ? (
            <View style={styles.group}>
              <Text style={styles.title}>この相談を終了しますか？</Text>
              <Text style={styles.lead}>運営の紹介受付は終了します。これまでの回答は引き続き確認できます。</Text>
              <PrimaryButton label={busy === 'close' ? '終了しています…' : '終了する'} disabled={!!busy} onPress={() => closeSurvey(survey.id)} />
              <Action label="キャンセル" disabled={!!busy} onPress={() => setCloseTarget(null)} />
            </View>
          ) : <Action label="この相談を終了する" disabled={!!busy} onPress={() => { setCloseFeedback(null); setCloseTarget(survey.id); }} />)}
        </View>
      ))}
    </Screen>
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.action, disabled && styles.disabled]}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

function FeedbackText({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  return <Text accessibilityLiveRegion="polite" style={[styles.body, feedback.error && styles.error]}>{feedback.text}</Text>;
}

const styles = StyleSheet.create({
  lead: { color: AppColors.muted, fontSize: 14, lineHeight: 22 },
  section: { marginTop: 10, color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  body: { color: AppColors.ink, fontSize: 15, lineHeight: 22 },
  survey: { gap: 8, borderTopWidth: 1, borderColor: AppColors.line, paddingTop: 12 },
  group: { gap: 8 },
  member: { minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: AppColors.line },
  memberText: { flex: 1, minWidth: 0, gap: 4 },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: AppColors.blueDark, fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  error: { color: '#A22525' },
});
