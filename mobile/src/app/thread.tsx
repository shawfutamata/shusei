import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BackBar } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { AppColors } from '@/constants/app';
import { messageApi, type ChatMessage } from '@/lib/api';
import { useBoard } from '@/lib/board-store';

const IMAGE_DAYS = 30;

export default function ThreadScreen() {
  const { chat, key, name } = useLocalSearchParams<{ chat: string; key?: string; name?: string }>();
  const board = useBoard();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<ScrollView>(null);
  const thread = board.threads.find((item) => item.chatId === chat);
  const partner = name || thread?.partnerName || '会員';
  const replaceThreads = useRef(board.replaceThreads);
  useEffect(() => { replaceThreads.current = board.replaceThreads; });

  useEffect(() => {
    if (!chat) return;
    let alive = true;
    messageApi.read(chat).then((result) => { if (alive) setMessages(result.messages); }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : '表示できませんでした。'); });
    if (key) messageApi.markRead(key).then((result) => replaceThreads.current(result.threads, result.unread)).catch(() => undefined);
    return () => { alive = false; };
  }, [chat, key]);

  useEffect(() => { scroller.current?.scrollToEnd({ animated: false }); }, [messages]);

  async function pickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('写真へのアクセスを許可してください。');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    const ready = await ImageManipulator.manipulateAsync(picked.assets[0].uri, [{ resize: { width: 1400 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
    setPhoto(ready.uri);
  }

  async function send() {
    if (!chat || (!body.trim() && !photo) || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = photo
        ? await messageApi.sendForm(chat, (() => { const form = new FormData(); form.append('body', body.trim()); form.append('image', { uri: photo, name: 'message.jpg', type: 'image/jpeg' } as unknown as Blob); return form; })())
        : await messageApi.send(chat, body.trim());
      setMessages(result.messages);
      setBody('');
      setPhoto('');
      void board.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '送れませんでした。');
    } finally { setBusy(false); }
  }

  function remove(message: ChatMessage) {
    Alert.alert('このメッセージを削除しますか？', '削除すると元に戻せません。相手の画面からも消えます。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => {
        messageApi.remove(message.id).then(() => setMessages((current) => (current ?? []).filter((item) => item.id !== message.id))).catch((cause) => setError(cause instanceof Error ? cause.message : '削除できませんでした。'));
      } },
    ]);
  }

  const direct = thread?.kind === 'dm' || (chat ?? '').startsWith('dm:');
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <BackBar title={direct ? `${partner}さんとのやり取り` : thread?.title || 'やり取り'} />
        <Text style={styles.lead}>{direct ? 'おふたりだけのやり取りです。ほかの会員には見えません。' : `${partner}さんとのやり取りです。ほかの会員には見えません。`}</Text>
        {thread?.partnerId ? <Pressable onPress={() => router.push({ pathname: '/member/[id]', params: { id: thread.partnerId } })}><Text style={styles.link}>プロフィールを見る</Text></Pressable> : null}
        <ScrollView ref={scroller} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {thread?.locked && <Text style={styles.locked}>届いたオファーの中身とやり取りは、スタンダードの会員向けです。</Text>}
          {thread && !thread.locked && thread.kind !== 'dm' && (
            <View style={[styles.opener, thread.offer.mine && styles.mine]}>
              <Text style={styles.openerKind}>{thread.offer.kind === 'self' ? 'オファー' : 'リファラル'}　{thread.offer.mine ? 'あなたが送りました' : `${partner}さんから届きました`}</Text>
              {!!thread.offer.body && <Text style={styles.body}>{thread.offer.body}</Text>}
            </View>
          )}
          {messages === null && !error ? <ActivityIndicator color={AppColors.blue} /> : null}
          {messages?.length === 0 && <Text style={styles.lead}>まだメッセージはありません。お礼やご連絡の段取りを、ここから送れます。</Text>}
          {messages?.map((message) => (
            <View key={message.id} style={[styles.bubble, message.mine ? styles.mine : styles.theirs]}>
              {!message.mine && <Text style={styles.who}>{message.senderName}</Text>}
              {!!message.body && <Text style={styles.body}>{message.body}</Text>}
              {!!message.imageUrl && <RemoteImage path={message.imageUrl} style={styles.photo} alt="送られた画像" />}
              {message.imageExpired && <Text style={styles.note}>画像の保存期間（{IMAGE_DAYS}日）が過ぎました</Text>}
              <Text style={styles.when}>{message.createdAt.slice(0, 16).replace('T', ' ')}{message.mine ? '　' : ''}</Text>
              {message.mine && <Pressable onPress={() => remove(message)}><Text style={styles.delete}>削除</Text></Pressable>}
            </View>
          ))}
          {!!error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>
        {!thread?.locked && (
          <View style={styles.composer}>
            {!!photo && <View style={styles.draft}><Image source={{ uri: photo }} style={styles.draftImage} alt="" /><Pressable onPress={() => setPhoto('')}><Text style={styles.delete}>×</Text></Pressable></View>}
            <View style={styles.bar}>
              <Pressable onPress={pickPhoto} accessibilityLabel="画像を選ぶ"><Text style={styles.pick}>画像</Text></Pressable>
              <TextInput value={body} onChangeText={setBody} placeholder={`${partner}さんへのメッセージ`} placeholderTextColor="#8A97AB" multiline maxLength={1000} style={styles.input} />
              <Pressable style={[styles.send, (busy || (!body.trim() && !photo)) && { opacity: 0.45 }]} onPress={send} disabled={busy || (!body.trim() && !photo)} accessibilityLabel="送る"><Text style={styles.sendText}>送る</Text></Pressable>
            </View>
            <Text style={styles.count}>{body.length}/1000　画像は{IMAGE_DAYS}日で消えます</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: AppColors.paper },
  lead: { paddingHorizontal: 16, color: '#4A5C76', fontSize: 13, lineHeight: 20 },
  link: { paddingHorizontal: 16, paddingVertical: 6, color: AppColors.blue, fontWeight: '800' },
  list: { padding: 16, gap: 10 },
  locked: { color: '#30425F', fontSize: 14, lineHeight: 22 },
  opener: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F4F8FF' },
  openerKind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  bubble: { maxWidth: '86%', padding: 12, borderRadius: 14, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E7F1FF' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: AppColors.line },
  who: { color: AppColors.muted, fontSize: 11 },
  body: { color: AppColors.ink, fontSize: 15, lineHeight: 22 },
  photo: { width: 180, height: 120, borderRadius: 10, backgroundColor: '#E8EEF6' },
  note: { color: AppColors.muted, fontSize: 12 },
  when: { color: '#8C98AA', fontSize: 10 },
  delete: { color: '#B42318', fontSize: 12, fontWeight: '800' },
  error: { color: '#9B3B2F', fontSize: 13 },
  composer: { padding: 10, gap: 4, borderTopWidth: 1, borderTopColor: AppColors.line, backgroundColor: '#fff' },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  draftImage: { width: 64, height: 48, borderRadius: 8 },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  pick: { color: AppColors.blue, fontWeight: '800', paddingVertical: 10 },
  input: { flex: 1, maxHeight: 140, minHeight: 42, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 12, backgroundColor: '#F7F9FC', color: AppColors.ink, fontSize: 15 },
  send: { minHeight: 42, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: AppColors.blue },
  sendText: { color: '#fff', fontWeight: '800' },
  count: { color: '#8C98AA', fontSize: 11, textAlign: 'right' },
});
