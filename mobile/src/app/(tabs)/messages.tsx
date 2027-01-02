import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Avatar, EmptyState, PrimaryButton, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { messageApi, type MessageThread } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBoard } from '@/lib/board-store';
import { shortDate } from '@/lib/board-view';
import { messagePinStorageKey, orderMessageThreads, readMessagePins, toggleMessagePin } from '@/lib/message-pins';

type Dialog = { thread: MessageThread; intent: 'menu' | 'hide' };
type PinRecord = { storageKey: string; keys: string[] };
type SwipeController = { close: () => void };
const actionWidth = 92;
const settleAnimation = { duration: 180, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };

export default function MessagesScreen() {
  const board = useBoard();
  const { user } = useAuth();
  const refreshIfStale = board.refreshIfStale;
  useFocusEffect(useCallback(() => { void refreshIfStale(); }, [refreshIfStale]));
  const storageKey = user ? messagePinStorageKey(user.userId) : null;
  const [pinRecord, setPinRecord] = useState<PinRecord | null>(null);
  const [failedStorageKey, setFailedStorageKey] = useState<string | null>(null);
  const [readAgain, setReadAgain] = useState(0);
  const [message, setMessage] = useState('');
  const [query,setQuery]=useState('');
  const [unreadOnly,setUnreadOnly]=useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const work = useRef(false);
  const openRow = useRef<{ key: string; swipe: SwipeController } | null>(null);
  const pins = pinRecord?.storageKey === storageKey ? pinRecord : null;
  const threads = orderMessageThreads(board.threads, pins?.keys ?? []).filter(t=>(!unreadOnly||t.unread>0)&&[t.partnerName,t.partnerCompany,t.title,t.locked?'':t.lastBody].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  useEffect(() => {
    if (!storageKey) return;
    let current = true;
    void SecureStore.getItemAsync(storageKey).then((value) => {
      if (!current) return;
      setPinRecord({ storageKey, keys: readMessagePins(value) });
      setFailedStorageKey(null);
    }).catch(() => { if (current) setFailedStorageKey(storageKey); });
    return () => { current = false; };
  }, [readAgain, storageKey]);

  function claimSwipe(key: string, swipe: SwipeController) {
    if (openRow.current?.key !== key) openRow.current?.swipe.close();
    openRow.current = { key, swipe };
  }

  function closeSwipe() {
    const previous = openRow.current;
    openRow.current = null;
    previous?.swipe.close();
  }

  function openDialog(thread: MessageThread, intent: Dialog['intent']) {
    if (work.current) return;
    closeSwipe();
    setDialog({ thread, intent });
  }

  async function changePin(thread: MessageThread) {
    if (!pins || work.current) return;
    work.current = true;
    setBusy(true);
    closeSwipe();
    setDialog(null);
    const keys = toggleMessagePin(pins.keys, thread.key);
    try {
      await SecureStore.setItemAsync(pins.storageKey, JSON.stringify(keys));
      setPinRecord({ storageKey: pins.storageKey, keys });
      setMessage(keys.includes(thread.key) ? '会話をこの端末で固定しました。' : '会話の固定を解除しました。');
    } catch { setMessage('会話の固定を保存できませんでした。もう一度お試しください。'); }
    finally { work.current = false; setBusy(false); }
  }

  async function hideThread(thread: MessageThread) {
    if (work.current) return;
    work.current = true;
    setBusy(true);
    try {
      const result = await messageApi.hide(thread.key);
      board.replaceThreads(result.threads, result.unread);
      setDialog(null);
      setMessage('会話を一覧から削除しました。');
      if (pins?.keys.includes(thread.key)) {
        const keys = pins.keys.filter((key) => key !== thread.key);
        setPinRecord({ storageKey: pins.storageKey, keys });
        await SecureStore.setItemAsync(pins.storageKey, JSON.stringify(keys)).catch(() => {
          setMessage('会話を削除しましたが、固定状態を端末に保存できませんでした。');
        });
      }
    } catch {
      setDialog(null);
      setMessage('会話を削除できませんでした。通信環境を確認して、もう一度お試しください。');
    } finally { work.current = false; setBusy(false); }
  }

  function openThread(thread: MessageThread) {
    if (openRow.current) { closeSwipe(); return; }
    router.push({ pathname: '/thread', params: { chat: thread.chatId, key: thread.key, name: thread.partnerName } });
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <Screen floatingAction header white refreshControl={<RefreshControl refreshing={board.refreshing} onRefresh={() => void board.refresh()} />}>
        <View style={styles.heading}><Text style={styles.headingTitle}>メッセージ</Text><Pressable accessibilityRole="button" accessibilityLabel="新規メッセージ" onPress={()=>router.push({pathname:'/search',params:{mode:'members'}})} style={styles.new}><Ionicons name="create-outline" size={23} color={AppColors.blueDark}/><Text style={styles.moreText}>新規</Text></Pressable></View>
        <View style={styles.search}><Ionicons name="search" size={18} color={AppColors.muted}/><TextInput accessibilityLabel="メッセージを検索" placeholder="名前・会社名・メッセージを検索" value={query} onChangeText={setQuery} style={styles.searchInput}/></View><View style={{flexDirection:'row',gap:7,marginTop:12,marginBottom:8}}>{[false,true].map(v=><Pressable key={String(v)} style={[styles.filter,unreadOnly===v&&styles.filterOn]} onPress={()=>setUnreadOnly(v)} accessibilityRole="button" accessibilityState={{selected:unreadOnly===v}}><Text style={styles.moreText}>{v?'未読':'すべて'}</Text></Pressable>)}</View>
        {!!message && <Text style={styles.status} accessibilityLiveRegion="polite">{message}</Text>}
        {failedStorageKey && failedStorageKey === storageKey ? <Pressable style={styles.retry} accessibilityRole="button" onPress={() => setReadAgain((value) => value + 1)}><Text style={styles.status}>固定状態を読み込めませんでした。再試行</Text></Pressable> : null}
        {board.messageError ? <Pressable onPress={() => void board.refresh()} accessibilityRole="button"><Text style={styles.status}>{board.messageError} 再試行</Text></Pressable> : null}
        {board.messageLoading && !threads.length ? <Text style={styles.lead}>読み込んでいます…</Text> : board.messageError && !threads.length ? null : threads.length === 0 ? (
          <EmptyState title={board.threads.length?"該当するメッセージはありません":"やり取りはまだありません"} text={board.threads.length?"検索条件や未読の絞り込みを変更してください。":"オファーやメッセージを送ると、相手とのやり取りがここにまとまります。"} action={<PrimaryButton label="案件を見る" onPress={() => router.push('/search')} />} />
        ) : (
          <View style={styles.list}>
            {threads.map((thread) => (
              <MessageSwipeRow key={thread.key} thread={thread} pinned={pins?.keys.includes(thread.key) ?? false} pinEnabled={!!pins && !busy} busy={busy}
                onClaim={(swipe) => claimSwipe(thread.key, swipe)}
                onClosed={() => { if (openRow.current?.key === thread.key) openRow.current = null; }}
                onPin={() => void changePin(thread)}
                onHide={() => openDialog(thread, 'hide')}
                onMenu={() => openDialog(thread, 'menu')}
                onThread={() => openThread(thread)}
                onProfile={() => {
                  if (openRow.current) { closeSwipe(); return; }
                  router.push({ pathname: '/member/[id]', params: { id: thread.partnerId } });
                }}
              />
            ))}
          </View>
        )}
      </Screen>
      <Modal transparent animationType="fade" visible={dialog !== null} onRequestClose={() => { if (!busy) setDialog(null); }}>
        {dialog ? (
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="キャンセル" onPress={()=>{if(!busy)setDialog(null)}}/><View style={[styles.modalCard,dialog.intent==='menu'&&styles.compactModal]} accessibilityViewIsModal>
              {dialog.intent==='hide'&&<Text accessibilityRole="header" style={styles.modalTitle}>一覧から削除しますか？</Text>}
              {dialog.intent === 'hide' ? (
                <>
                  <Text style={styles.lead}>相手の画面には残ります。新しいメッセージが届くと、また一覧に表示されます。</Text>
                  <DialogButton label={busy ? '削除中…' : '一覧から削除'} danger disabled={busy} onPress={() => void hideThread(dialog.thread)} />
                </>
              ) : (
                <View style={styles.compactRows}>
                  <DialogButton compact label={pins?.keys.includes(dialog.thread.key) ? '固定を解除' : '固定する'} disabled={!pins || busy} onPress={() => void changePin(dialog.thread)} />
                  <DialogButton compact label="一覧から削除…" danger disabled={busy} onPress={() => setDialog({ thread: dialog.thread, intent: 'hide' })} />
                  <DialogButton compact label="キャンセル" disabled={busy} onPress={() => setDialog(null)} />
                </View>
              )}
              {dialog.intent==='hide'&&<DialogButton label="キャンセル" disabled={busy} onPress={() => setDialog(null)} />}
            </View>
          </View>
        ) : null}
      </Modal>
    </GestureHandlerRootView>
  );
}

function DialogButton({ label, danger = false, disabled, onPress,compact=false }: { compact?:boolean;label: string; danger?: boolean; disabled: boolean; onPress: () => void }) {
  return <Pressable style={[styles.dialogButton, danger && styles.dangerButton, compact&&styles.compactButton, disabled && styles.disabled]} accessibilityRole="button" disabled={disabled} onPress={onPress}>
    <Text style={[styles.dialogText,compact&&styles.compactText,danger && styles.dangerText]}>{label}</Text>
  </Pressable>;
}

function MessageSwipeRow({ thread, pinned, pinEnabled, busy, onClaim, onClosed, onPin, onHide, onMenu, onThread, onProfile }: {
  thread: MessageThread; pinned: boolean; pinEnabled: boolean; busy: boolean;
  onClaim: (swipe: SwipeController) => void; onClosed: () => void;
  onPin: () => void; onHide: () => void; onMenu: () => void; onThread: () => void; onProfile: () => void;
}) {
  const offset = useSharedValue(0);
  const origin = useSharedValue(0);
  const settled = useSharedValue(0);
  const [actions, setActions] = useState<'left' | 'right' | null>(null);
  const animatedRow = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const pinReveal = useAnimatedStyle(() => ({ opacity: offset.get() > 0 ? 1 : 0 }));
  const deleteReveal = useAnimatedStyle(() => ({ opacity: offset.get() < 0 ? 1 : 0 }));

  function close() {
    setActions(null);
    settled.set(0);
    offset.set(withTiming(0, settleAnimation));
  }
  function claim() {
    setActions(null);
    onClaim({ close });
  }
  function reveal(destination: number) {
    setActions(destination > 0 ? 'left' : destination < 0 ? 'right' : null);
    if (destination === 0) onClosed();
  }

  const gesture = Gesture.Pan()
    .enabled(!busy)
    .activeOffsetX([-16, 16])
    .failOffsetY([-28, 28])
    .onStart(() => {
      cancelAnimation(offset);
      origin.set(offset.get());
      runOnJS(claim)();
    })
    .onUpdate(({ translationX }) => {
      offset.set(Math.min(actionWidth, Math.max(-actionWidth, origin.get() + translationX)));
    })
    .onEnd(({ velocityX }) => {
      const projected = offset.get() + Math.min(24, Math.max(-24, velocityX * 0.03));
      const next = projected > 28 ? actionWidth : projected < -28 ? -actionWidth : 0;
      settled.set(next);
      offset.set(withTiming(next, settleAnimation, (finished) => {
        if (finished) runOnJS(reveal)(next);
      }));
    })
    .onFinalize((_, success) => {
      if (success) return;
      // iOSの縦スクロールや戻る操作で途中キャンセルされても、十分に横へ動いていれば開いたままにする。
      const current = offset.get();
      const next = current > 28 ? actionWidth : current < -28 ? -actionWidth : settled.get();
      settled.set(next);
      offset.set(withTiming(next, settleAnimation, (finished) => {
        if (finished) runOnJS(reveal)(next);
      }));
    });

  function actionPanel(side: 'left' | 'right', node: ReactNode) {
    const revealed = actions === side;
    return <Animated.View style={[styles.swipeActionHost, side === 'left' ? styles.swipeLeft : styles.swipeRight, side === 'left' ? pinReveal : deleteReveal]}
      pointerEvents={revealed ? 'auto' : 'none'} importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!revealed} aria-hidden={!revealed}>{node}</Animated.View>;
  }

  return (
    <View style={styles.swipeContainer} testID={`message-swipe-${thread.key}`}>
      {actionPanel('left', <Pressable style={[styles.swipeAction, styles.pinAction]} accessibilityRole="button" accessibilityLabel={pinned ? '固定を解除' : '固定する'} disabled={!pinEnabled} onPress={onPin}>
        <Ionicons name={pinned ? 'pin' : 'pin-outline'} size={21} color="#FFF" /><Text style={styles.actionText}>{pinned ? '固定を解除' : '固定する'}</Text>
      </Pressable>)}
      {actionPanel('right', <Pressable style={[styles.swipeAction, styles.deleteAction]} accessibilityRole="button" accessibilityLabel="一覧から削除" disabled={busy} onPress={onHide}>
        <Ionicons name="trash-outline" size={21} color="#FFF" /><Text style={styles.actionText}>一覧から削除</Text>
      </Pressable>)}
      <GestureDetector gesture={gesture}>
        <Animated.View style={animatedRow}>
          <View style={styles.row}>
            <Pressable onPress={onProfile} accessibilityRole="button" accessibilityLabel={`${thread.partnerName}さんのプロフィール`}>
              <Avatar path={thread.partnerAvatarUrl} name={thread.partnerName} size={52} />
            </Pressable>
            <Pressable style={styles.main} onPress={onThread} accessibilityRole="button" accessibilityLabel={`${thread.partnerName}さんとの会話`} accessibilityHint={pinned ? '固定中' : undefined}>
              <View style={styles.nameRow}>
                {pinned ? <Ionicons name="pin" size={15} color={AppColors.blueDark} accessibilityLabel="固定中" /> : null}
                <Text style={styles.name} numberOfLines={1}>{thread.partnerName}{thread.partnerCompany ? `　${thread.partnerCompany}` : ''}</Text>
              </View>
              {thread.kind!=='dm'&&<Text style={styles.subject} numberOfLines={1}>{thread.kind==='ad'?'広告':'案件'}：{thread.title}</Text>}
              <Text style={[styles.body,thread.unread>0&&styles.unreadText]} numberOfLines={1}>{thread.locked ? 'スタンダードの会員向けの内容です' : thread.lastBody}</Text>
            </Pressable>
            <View style={styles.side}>
              <Text style={styles.when}>{shortDate(thread.lastAt)}</Text>
              {thread.unread > 0 ? <Text style={styles.badge}>{thread.unread > 99 ? '99+' : thread.unread}</Text> : null}
              <Pressable style={styles.more} onPress={onMenu} accessibilityRole="button" accessibilityLabel={`${thread.partnerName}さんとの会話の操作`} disabled={busy}>
                <Ionicons name="ellipsis-horizontal" size={17} color={AppColors.blueDark} />

              </Pressable>
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1,backgroundColor:'#fff' },
  heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},headingTitle:{fontSize:24,fontWeight:'900',color:AppColors.ink},new:{flexDirection:'row',alignItems:'center',gap:3,padding:7},search:{flexDirection:'row',alignItems:'center',gap:7,backgroundColor:'#f2f4f7',borderRadius:12,paddingHorizontal:10,minHeight:42},searchInput:{flex:1,minWidth:0,color:AppColors.ink,fontSize:13},filter:{borderWidth:1,borderColor:AppColors.line,borderRadius:22,paddingHorizontal:14,paddingVertical:7,backgroundColor:'#fff'},filterOn:{backgroundColor:'#e7eff9',borderColor:'#e7eff9'},unreadText:{fontWeight:'900',color:AppColors.ink},
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  status: { color: AppColors.blueDark, fontSize: 13, lineHeight: 19 },
  retry: { minHeight: 44, justifyContent: 'center' },
  list: { gap: 0,backgroundColor:'#fff' },
  swipeContainer: { overflow: 'hidden', borderBottomWidth: 1, borderColor:'#f0f3f6', backgroundColor: '#FFF' },
  row: { minHeight: 65, backgroundColor: '#FFF', paddingHorizontal: 3, paddingVertical: 7, flexDirection: 'row', gap: 9, alignItems: 'center' },
  main: { minHeight: 48, flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flexShrink: 1, color: AppColors.ink, fontSize: 15, fontWeight: '800' },
  subject: { color: AppColors.blueDark, fontSize: 12, fontWeight: '700' },
  body: { color: '#52637A', fontSize: 13, lineHeight: 19 },
  side: { alignItems: 'flex-end', gap: 2 },
  when: { color: '#61758E', fontSize: 11, fontWeight: '700' },
  badge: { minWidth: 22, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden', borderRadius: 11, backgroundColor: AppColors.blue, color: '#fff', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  more: { minWidth: 32, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: AppColors.blueDark, fontSize: 10, fontWeight: '700' },
  swipeActionHost: { position: 'absolute', width: actionWidth, top: 0, bottom: 0 },
  swipeLeft: { left: 0 },
  swipeRight: { right: 0 },
  swipeAction: { flex: 1, padding: 7, alignItems: 'center', justifyContent: 'center', gap: 5 },
  pinAction: { backgroundColor: AppColors.blueDark },
  deleteAction: { backgroundColor: '#A63138' },
  actionText: { color: '#FFF', textAlign: 'center', fontSize: 13, fontWeight: '800', flexShrink: 1 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(21,41,67,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 420, padding: 18, gap: 10, borderRadius: 16, backgroundColor: '#FFF' },
  compactModal:{width:'86%',maxWidth:340,padding:0,gap:0,overflow:'hidden'},compactRows:{gap:0},compactButton:{borderRadius:0,backgroundColor:'#fff',borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:AppColors.line},compactText:{fontWeight:'500',color:AppColors.muted},
  modalTitle: { color: AppColors.ink, fontSize: 18, fontWeight: '900' },
  dialogButton: { minHeight: 49, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#EEF5FF' },
  dialogText: { color: AppColors.blueDark, fontSize: 15, fontWeight: '800' },
  dangerButton: { backgroundColor: '#FCEBEB' },
  dangerText: { color: '#922830' },
  disabled: { opacity: 0.5 },
});
