import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, BackBar } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors } from '@/constants/app';
import { messageApi, type ChatMessage } from '@/lib/api';
import { MemberReportSheet } from '@/components/member-report-sheet';
import { useBoard } from '@/lib/board-store';
import { sameConversationMessages, startConversationPolling } from '@/lib/conversation-parity';

const IMAGE_DAYS = 30;
const COMPOSER_LINE_HEIGHT = 22;

export default function ThreadScreen() {
  const { chat, key, name } = useLocalSearchParams<{ chat: string; key?: string; name?: string }>();
  if (!chat) return <SafeAreaView style={styles.safe}><View style={styles.missing}><BackBar title="やり取り" /><Text style={styles.lead}>このやり取りは表示できません。</Text></View></SafeAreaView>;
  // 別の相手に遷移した場合、前の会話の内容や下書き、拡大画像を引き継がない。
  return <Conversation key={chat} chat={chat} threadKey={key} name={name} />;
}

function Conversation({ chat, threadKey, name }: { chat: string; threadKey?: string; name?: string }) {
  const board = useBoard();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const mutation = useRef({ pending: false, revision: 0 });
  const shouldFollow = useRef(true);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reportingId, setReportingId] = useState('');
  const scroller = useRef<ScrollView>(null);
  const thread = board.threads.find((item) => item.chatId === chat);
  const partner = name || thread?.partnerName || '会員';
  const locked = !!thread?.locked;
  const readKey = threadKey || thread?.key;
  const expanded = !locked && expandedId ? messages?.find((message) => message.id === expandedId && !message.imageExpired) : null;
  const replaceThreads = useRef(board.replaceThreads);
  const direct = thread?.kind === 'dm' || chat.startsWith('dm:');
  const subtitle = direct ? 'メッセージ' : thread?.title || 'やり取り';
  const request = thread?.kind === 'intro' ? board.requests.find((item) => item.id === thread.requestId) : undefined;
  useEffect(() => { replaceThreads.current = board.replaceThreads; });

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => listener.remove();
  }, []);

  useFocusEffect(useCallback(() => {
    if (locked || !appActive) return;
    return startConversationPolling(
      async () => {
        const revision = mutation.current.revision;
        try {
          const { messages: result } = await messageApi.read(chat);
          return mutation.current.revision === revision ? result : null;
        } catch (error) {
          if (mutation.current.revision !== revision) return null;
          throw error;
        }
      },
      (result) => {
        if (!result) return;
        setMessages((current) => sameConversationMessages(current, result) ? current : result);
        setLoadError('');
      },
      (cause) => setLoadError(cause instanceof Error ? cause.message : '表示できませんでした。'),
      () => !mutation.current.pending,
    );
  }, [appActive, chat, locked]));

  useFocusEffect(useCallback(() => {
    if (!readKey || locked) return;
    let alive = true;
    messageApi.markRead(readKey).then(({ threads, unread }) => {
      if (alive) replaceThreads.current(threads, unread);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [locked, readKey]));

  async function pickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const ready = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 1400 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
    setPhoto(ready.uri);
  }

  async function send() {
    if (locked || (!body.trim() && !photo) || mutation.current.pending) return;
    mutation.current = { pending: true, revision: mutation.current.revision + 1 };
    setBusy(true);
    setError('');
    try {
      const result = photo
        ? await messageApi.sendForm(chat, (() => { const form = new FormData(); form.append('body', body.trim()); form.append('image', { uri: photo, name: 'message.jpg', type: 'image/jpeg' } as unknown as Blob); return form; })())
        : await messageApi.send(chat, body.trim());
      shouldFollow.current = true;
      setMessages(result.messages);
      setLoadError('');
      setBody('');
      setPhoto('');
      void board.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '送れませんでした。');
    } finally {
      mutation.current.pending = false;
      setBusy(false);
    }
  }

  function remove(message: ChatMessage) {
    Alert.alert('このメッセージを削除しますか？', '削除すると元に戻せません。相手の画面からも消えます。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: async () => {
        if (mutation.current.pending) return;
        mutation.current = { pending: true, revision: mutation.current.revision + 1 };
        setBusy(true);
        setError('');
        try {
          await messageApi.remove(message.id);
          setMessages((current) => (current ?? []).filter((item) => item.id !== message.id));
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : '削除できませんでした。');
        } finally {
          mutation.current.pending = false;
          setBusy(false);
        }
      } },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.chatHeader}>
          <Pressable style={styles.back} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="戻る">
            <Ionicons name="chevron-back" size={26} color={AppColors.ink} accessible={false} />
          </Pressable>
          <Avatar path={thread?.partnerAvatarUrl} name={partner} size={36} />
          <View style={styles.headerText}>
            <Text style={styles.headerName} numberOfLines={1}>{partner}</Text>
            <Text style={styles.headerSubject} numberOfLines={1}>{subtitle}</Text>
          </View>
        </View>
        <ScrollView ref={scroller} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => { if (shouldFollow.current) scroller.current?.scrollToEnd({ animated: false }); }}
          onScroll={({ nativeEvent }) => {
            shouldFollow.current = nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y < 48;
          }} scrollEventThrottle={32}>
          <View style={styles.intro}>
            <Avatar path={thread?.partnerAvatarUrl} name={partner} size={72} />
            <Text style={styles.introName}>{partner}</Text>
            {!!thread?.partnerCompany && <Text style={styles.introMeta}>{thread.partnerCompany}</Text>}
            {thread?.partnerId ? (
              <Pressable style={styles.profileButton} onPress={() => router.push({ pathname: '/member/[id]', params: { id: thread.partnerId } })}
                accessibilityRole="button" accessibilityLabel={`${partner}さんのプロフィールを見る`}>
                <Text style={styles.profileButtonText}>プロフィールを見る</Text>
              </Pressable>
            ) : null}
            <Text style={styles.introNote}>{partner}さんとのやり取りです。{'\n'}ほかの会員には見えません。</Text>
            {!direct && !!thread?.title && (request
              ? <Pressable onPress={() => router.push({ pathname: '/request/[id]', params: { id: request.id } })} accessibilityRole="link">
                  <Text style={styles.subjectLink} numberOfLines={1}>案件：{thread.title}</Text>
                </Pressable>
              : <Text style={styles.subjectQuiet} numberOfLines={1}>{thread.kind === 'ad' ? '広告' : '案件'}：{thread.title}</Text>)}
          </View>
          {locked && <Text style={styles.locked}>このオファーのやり取りは表示できません。</Text>}
          {thread && !thread.locked && thread.kind !== 'dm' && (
            <View style={[styles.opener, thread.offer.mine && styles.mine]}>
              <Text style={styles.openerKind}>{thread.offer.kind === 'self' ? 'オファー' : 'リファラル'}　{thread.offer.mine ? 'あなたが送りました' : `${partner}さんから届きました`}</Text>
              {!!thread.offer.body && <Text style={styles.body}>{thread.offer.body}</Text>}
            </View>
          )}
          {!locked && messages === null && !loadError ? <ActivityIndicator color={AppColors.blue} /> : null}
          {!locked && messages?.length === 0 && <Text style={styles.empty}>まだメッセージはありません。お礼やご連絡の段取りを、ここから送れます。</Text>}
          {!locked && messages?.map((message, index) => {
            const previous = messages[index - 1];
            const first = !previous || previous.mine !== message.mine;
            return (
              <View key={message.id} style={[styles.row, message.mine ? styles.rowMine : styles.rowTheirs, first && styles.rowFirst]}>
                {!message.mine && <View style={styles.faceSlot}>{first ? <Avatar path={message.senderAvatarUrl} name={message.senderName} size={28} /> : null}</View>}
                <View style={[styles.bubble, message.mine ? styles.mine : styles.theirs]}>
                  {!message.mine && first && <Text style={styles.who}>{message.senderName}</Text>}
                  {!!message.body && <Text style={styles.body}>{message.body}</Text>}
                  {!!message.imageUrl && !message.imageExpired && (
                    <Pressable style={styles.photoAction} onPress={() => setExpandedId(message.id)} accessibilityRole="button" accessibilityLabel="送られた画像を拡大">
                      <RemoteImage path={message.imageUrl} style={styles.photo} alt="" />
                      <Text style={styles.photoHint}>画像を拡大</Text>
                    </Pressable>
                  )}
                  {message.imageExpired && <Text style={styles.note}>画像の保存期間（{IMAGE_DAYS}日）が過ぎました</Text>}
                  <Text style={styles.when}>{message.createdAt.slice(0, 16).replace('T', ' ')}{message.mine ? '　' : ''}</Text>
                  {message.mine && <Pressable onPress={() => remove(message)}><Text style={styles.delete}>削除</Text></Pressable>}
                  {!message.mine && <Pressable onPress={() => setReportingId(message.id)}><Text style={styles.delete}>異議申し立て</Text></Pressable>}
                </View>
              </View>
            );
          })}
          {!locked && !!loadError && <Text style={styles.error}>{loadError}</Text>}
          {!locked && !!error && <Text style={styles.error}>{error}</Text>}
        {!!reportingId && <MemberReportSheet targetKind="message" targetId={reportingId} title="このメッセージ" onClose={() => setReportingId('')} />}
        </ScrollView>
        {!locked && (
          <View style={styles.composer}>
            {!!photo && <View style={styles.draft}><Image source={{ uri: photo }} style={styles.draftImage} alt="" /><Pressable onPress={() => setPhoto('')}><Text style={styles.delete}>×</Text></Pressable></View>}
            <ComposerRow body={body} partner={partner} onChangeText={setBody}
              onPickPhoto={pickPhoto} onSend={send} sendDisabled={busy || (!body.trim() && !photo)} />
            <Text style={styles.count}>{body.length}/1000　画像は{IMAGE_DAYS}日で消えます</Text>
          </View>
        )}
      </KeyboardAvoidingView>
      {!!expanded?.imageUrl && <ConversationImage key={expanded.imageUrl} path={expanded.imageUrl} onClose={() => setExpandedId('')} />}
    </SafeAreaView>
  );
}

function ComposerRow({ body, partner, onChangeText, onPickPhoto, onSend, sendDisabled }: {
  body: string; partner: string; onChangeText: (value: string) => void;
  onPickPhoto: () => void; onSend: () => void; sendDisabled: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const line = Math.ceil(COMPOSER_LINE_HEIGHT * fontScale);
  const height = Math.max(52, 2 * line + 8);
  const placeholder = `${partner}さんへのメッセージ`;
  const measureText = body.endsWith('\n') ? `${body} ` : body || placeholder;

  return (
    <View style={[styles.bar, { height }]}>
      <Pressable style={styles.pick} onPress={onPickPhoto} accessibilityRole="button" accessibilityLabel="画像を追加">
        <Text style={styles.pickPlus}>＋</Text>
      </Pressable>
      <View style={styles.inputBox}>
        <Text aria-hidden importantForAccessibility="no" pointerEvents="none"
          style={[styles.inputText, styles.measureText]}
          onLayout={(event) => setMeasuredHeight(Math.ceil(event.nativeEvent.layout.height))}
        >{measureText}</Text>
        <TextInput accessibilityLabel="メッセージ" value={body} onChangeText={onChangeText} placeholder={placeholder}
          placeholderTextColor="#8A97AB" multiline scrollEnabled maxLength={1000}
          style={[styles.inputText, styles.input, { height: Math.min(height - 6, Math.max(line, measuredHeight) + 2) }]} />
      </View>
      <Pressable style={[styles.send, sendDisabled && styles.sendDisabled]} onPress={onSend} disabled={sendDisabled}
        accessibilityRole="button" accessibilityLabel="送る" accessibilityState={{ disabled: sendDisabled }}>
        <Text style={styles.sendText}>送る</Text>
      </Pressable>
    </View>
  );
}

function ConversationImage({ path, onClose }: { path: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.imageViewer} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Pressable style={styles.imageClose} onPress={onClose} accessibilityRole="button" accessibilityLabel="閉じる">
          <Text style={styles.imageCloseText}>× 閉じる</Text>
        </Pressable>
        {failed ? <Text style={styles.imageError} accessibilityRole="alert">画像を表示できませんでした。</Text> : (
          <RemoteImage path={path} style={styles.imageFull} contentFit="contain" cachePolicy="none" alt="拡大した画像" onError={() => setFailed(true)} />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: AppColors.paper },
  missing: { paddingHorizontal: 16, paddingTop: 4 },
  chatHeader: { minHeight: 56, paddingRight: 16, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: AppColors.line },
  back: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, minWidth: 0 },
  headerName: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  headerSubject: { marginTop: 1, color: AppColors.muted, fontSize: 12, fontWeight: '700' },
  intro: { alignItems: 'center', paddingTop: 8, paddingBottom: 8, gap: 4 },
  introName: { marginTop: 8, color: AppColors.ink, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  introMeta: { color: AppColors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  profileButton: { marginTop: 8, minHeight: 44, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: '#E7EEF7' },
  profileButtonText: { color: '#243854', fontSize: 14, fontWeight: '800' },
  introNote: { marginTop: 8, color: '#5D6D82', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  subjectLink: { marginTop: 6, color: AppColors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center', textDecorationLine: 'underline' },
  subjectQuiet: { marginTop: 6, color: AppColors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  lead: { color: '#4A5C76', fontSize: 13, lineHeight: 20 },
  list: { padding: 16, gap: 10 },
  locked: { color: '#30425F', fontSize: 14, lineHeight: 22, textAlign: 'center' },
  empty: { color: '#4A5C76', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  opener: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F4F8FF' },
  openerKind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  rowFirst: { marginTop: 4 },
  faceSlot: { width: 28, alignItems: 'center' },
  bubble: { maxWidth: '82%', padding: 12, borderRadius: 16, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E7F1FF' },
  theirs: { backgroundColor: '#fff', borderWidth: 1, borderColor: AppColors.line },
  who: { color: AppColors.muted, fontSize: 11 },
  body: { color: AppColors.ink, fontSize: 15, lineHeight: 22 },
  photo: { width: 180, height: 120, borderRadius: 10, backgroundColor: '#E8EEF6' },
  photoAction: { minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%', gap: 5 },
  photoHint: { color: AppColors.blueDark, fontSize: 14, fontWeight: '700' },
  imageViewer: { flex: 1, backgroundColor: '#111827', padding: 12 },
  imageClose: { alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 14, minHeight: 48 },
  imageCloseText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  imageFull: { flex: 1, width: '100%' },
  imageError: { color: '#fff', textAlign: 'center', marginTop: 16 },
  note: { color: AppColors.muted, fontSize: 12 },
  when: { color: '#7D8BA0', fontSize: 11 },
  delete: { color: '#B42318', fontSize: 12, fontWeight: '800' },
  error: { color: '#9B3B2F', fontSize: 13 },
  composer: { padding: 10, gap: 4, borderTopWidth: 1, borderTopColor: AppColors.line, backgroundColor: '#fff' },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  draftImage: { width: 64, height: 48, borderRadius: 8 },
  bar: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  pick: { width: 48, alignItems: 'center', justifyContent: 'center' },
  pickPlus: { color: AppColors.blue, fontWeight: '800', fontSize: 24, lineHeight: 28, textAlign: 'center', includeFontPadding: false },
  inputBox: { flex: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: 10, overflow: 'hidden',
    borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 12, backgroundColor: '#F7F9FC' },
  inputText: { color: AppColors.ink, fontSize: 15, lineHeight: COMPOSER_LINE_HEIGHT, textAlign: 'center', includeFontPadding: false },
  measureText: { position: 'absolute', left: 10, right: 10, top: 0, opacity: 0 },
  input: { padding: 0, margin: 0, borderWidth: 0, textAlignVertical: 'center' },
  send: { minWidth: 52, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: AppColors.blue },
  sendDisabled: { opacity: 0.45 },
  sendText: { color: '#fff', fontWeight: '800', fontSize: 14, lineHeight: 20, textAlign: 'center', includeFontPadding: false },
  count: { color: '#8C98AA', fontSize: 11, textAlign: 'right' },
});
