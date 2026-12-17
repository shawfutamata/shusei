import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BackBar, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { messageApi, type ChatMessage } from '@/lib/api';
import { useBoard } from '@/lib/board-store';

export default function ThreadScreen() {
  const { chat, key, name } = useLocalSearchParams<{ chat: string; key?: string; name?: string }>();
  const board = useBoard();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const thread = board.threads.find((item) => item.chatId === chat);
  const replaceThreads = useRef(board.replaceThreads);
  useEffect(() => { replaceThreads.current = board.replaceThreads; });

  useEffect(() => {
    if (!chat) return;
    let alive = true;
    messageApi.read(chat).then((result) => { if (alive) setMessages(result.messages); }).catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : '表示できませんでした。'); });
    if (key) messageApi.markRead(key).then((result) => replaceThreads.current(result.threads, result.unread)).catch(() => undefined);
    return () => { alive = false; };
  }, [chat, key]);

  async function send() {
    if (!chat || !body.trim()) return;
    setBusy(true);
    try {
      const result = await messageApi.send(chat, body.trim());
      setMessages(result.messages);
      setBody('');
      void board.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '送れませんでした。');
    } finally { setBusy(false); }
  }

  return (
    <Screen>
      <BackBar title={name || 'メッセージ'} />
      {thread?.partnerId ? <Pressable onPress={() => router.push({ pathname: '/member/[id]', params: { id: thread.partnerId } })}><Text style={styles.profile}>プロフィールを見る</Text></Pressable> : null}
      {thread?.locked && <Text style={styles.locked}>このやり取りの中身は、スタンダードの会員向けです。</Text>}
      {thread && !thread.locked && thread.offer.body ? <View style={styles.offer}><Text style={styles.offerKind}>{thread.offer.kind === 'self' ? 'オファー' : 'リファラル'}</Text><Text style={styles.body}>{thread.offer.body}</Text></View> : null}
      {messages.map((message) => (
        <View key={message.id} style={[styles.bubble, message.mine ? styles.mine : styles.theirs]}>
          <Text style={styles.who}>{message.senderName}</Text>
          {!!message.body && <Text style={styles.body}>{message.body}</Text>}
          {message.imageExpired && <Text style={styles.note}>画像の保存期限が過ぎています</Text>}
        </View>
      ))}
      {!messages.length && !error && <ActivityIndicator color={AppColors.blue} />}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!thread?.locked && <>
        <TextInput value={body} onChangeText={setBody} placeholder="メッセージを書く" placeholderTextColor="#8A97AB" multiline style={styles.input} />
        <Pressable style={[styles.send, busy && { opacity: 0.55 }]} onPress={send} disabled={busy}><Text style={styles.sendText}>{busy ? '送信中…' : '送る'}</Text></Pressable>
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { color: AppColors.blue, fontWeight: '800' },
  locked: { color: '#30425F', fontSize: 14, lineHeight: 22 },
  offer: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F4F8FF' },
  offerKind: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  bubble: { maxWidth: '100%', padding: 12, borderRadius: 12, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#E7F1FF' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: AppColors.line },
  who: { color: AppColors.muted, fontSize: 11 },
  body: { color: AppColors.ink, fontSize: 15, lineHeight: 22 },
  note: { color: AppColors.muted, fontSize: 12 },
  error: { color: '#9B3B2F', fontSize: 13 },
  input: { minHeight: 80, padding: 12, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 10, backgroundColor: '#fff', color: AppColors.ink, fontSize: 15 },
  send: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: AppColors.blue },
  sendText: { color: '#fff', fontWeight: '800' },
});
