import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BackBar, EmptyState, Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { adHistoryApi, draftApi, requestApi, type AdSlot, type MemberDraft, type MyRequest } from '@/lib/api';
import { useAdSheet } from '@/lib/ad-sheet';
import { useBoard } from '@/lib/board-store';
import { SocialList } from '@/components/social-feed';
import { adTone, endedAdEditNote, placementName, workIntentLabel } from '@/lib/board-view';
import { isRecruiting, listingDeadlineLabel } from '@/lib/listing-deadline';

export default function PostsScreen() {
  const board = useBoard();
  const { openAdSheet } = useAdSheet();
  const [kind, setKind] = useState<'request' | 'ad'>('request');
  const [requests, setRequests] = useState<MyRequest[]>([]);
  const [ads, setAds] = useState<AdSlot[] | null>(null);
  const [drafts, setDrafts] = useState<MemberDraft[]>([]);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [menu, setMenu] = useState<{ kind: 'request' | 'ad'; id: string; title: string } | null>(null);
  function load() {
    requestApi.mine().then((result) => setRequests(result.requests)).catch(() => setRequests([]));
    adHistoryApi.mine().then((result) => setAds(result.ads)).catch(() => setAds([]));
    draftApi.list().then((result) => setDrafts(result.drafts)).catch(() => setDrafts([]));
  }
  useFocusEffect(useCallback(() => { load(); }, []));
  const today = new Date().toISOString().slice(0, 10);
  const openCount = requests.filter((item) => isRecruiting(item, today)).length;
  const shown = useMemo(() => requests.filter((item) => filter === 'all' || (filter === 'open') === isRecruiting(item, today)), [filter, requests, today]);
  function confirmRemove(id: string) {
    Alert.alert('削除しますか', 'オファーとやり取りも消えます。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { requestApi.remove(id).then(() => { load(); void board.refresh(); }).catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')); } },
    ]);
  }
  function confirmRemoveAd(id: string, title: string) {
    Alert.alert('この広告を削除しますか', `${title || 'この広告'}を自分の投稿から消します。掲載中ならその場で止まり、空いた枠はほかの方が申し込めます。元に戻せません。`, [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => {
        void adHistoryApi.remove(id).then(() => { load(); void board.refresh(); })
          .catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : ''));
      } },
    ]);
  }
  async function copyRequest(id: string) {
    await Clipboard.setStringAsync(`${serviceUrl}/?request=${encodeURIComponent(id)}`);
    Alert.alert('コピーしました', '案件のURLをコピーしました。');
  }
  function confirmRemoveDraft(id: string) {
    Alert.alert('下書きを削除しますか', '保存した内容は元に戻せません。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { draftApi.remove(id).then(load).catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')); } },
    ]);
  }
  return (
    <Screen>
      <BackBar title="自分の投稿" />
      <Text style={styles.title}>活動ブログ・下書き</Text>
      <Pressable onPress={() => router.push('/social-edit')}><Text style={{color:AppColors.blue,fontWeight:'800'}}>＋ ブログを書く</Text></Pressable>
      <SocialList scope="mine" />
      <Text style={styles.lead}>掲示板への投稿と、広告とを切り替えて見られます。</Text>
      {drafts.length > 0 && <View style={styles.drafts}>
        <Text style={styles.kind}>下書き {drafts.length}件</Text>
        {drafts.map((draft) => (
          <View key={draft.id} style={styles.card}>
            <Text style={styles.meta}>{draft.kind === 'ad' ? '広告の下書き' : '投稿の下書き'}　{draft.updatedAt.slice(0, 10).replace(/-/g, '/')}</Text>
            <Text style={styles.title}>{String(draft.payload.title || '（タイトル未入力）')}</Text>
            <View style={styles.actions}>
              <Pressable onPress={() => {
                if (draft.kind === 'ad') openAdSheet({ draftId: draft.id, title: String(draft.payload.title ?? ''), description: String(draft.payload.description ?? '') });
                else router.push({ pathname: '/(tabs)/create', params: { draftId: draft.id } });
              }}><Text style={styles.link}>続きを書く</Text></Pressable>
              <Pressable onPress={() => confirmRemoveDraft(draft.id)}><Text style={styles.danger}>削除する</Text></Pressable>
            </View>
          </View>
        ))}
      </View>}
      <View style={styles.row}>
        <Tab label={`掲示板への投稿 ${requests.length}`} selected={kind === 'request'} onPress={() => setKind('request')} />
        <Tab label={`広告 ${ads?.length ?? ''}`} selected={kind === 'ad'} onPress={() => setKind('ad')} />
      </View>
      {kind === 'request' ? <>
        <Text style={styles.meta}>投稿 {requests.length}件　募集中 {openCount}件　届いたオファー {requests.reduce((sum, item) => sum + item.introCount, 0)}件</Text>
        <View style={styles.row}>
          {([['all', 'すべて'], ['open', '募集中'], ['closed', '募集終了']] as const).map(([key, label]) => <Tab key={key} label={label} selected={filter === key} onPress={() => setFilter(key)} />)}
        </View>
        {shown.length ? shown.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Pressable accessibilityRole="link" style={styles.requestLink} onPress={() => router.push({ pathname: '/request/[id]', params: { id: item.id } })}>
                <Text style={styles.meta}>{isRecruiting(item, today) ? '募集中' : '募集終了'}　{item.createdAt.slice(0, 10).replace(/-/g, '/')}</Text>
                <Text style={styles.kind}>{workIntentLabel(item.workIntent)}</Text>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.meta}>募集期限 {listingDeadlineLabel(item.deadline)}　オファー {item.offerCount}件　リファラル {item.referralCount}件{item.imageCount ? `　写真 ${item.imageCount}枚` : ''}{item.hasVideo ? '　動画あり' : ''}</Text>
                <Text style={styles.link}>案件の詳細を見る ›</Text>
              </Pressable>
              <Pressable style={styles.more} onPress={() => setMenu({ kind: 'request', id: item.id, title: item.title })} accessibilityRole="button" accessibilityLabel={`${item.title}の操作`}>
                <Text style={styles.moreText}>⋯</Text>
              </Pressable>
            </View>
          </View>
        )) : <EmptyState title={requests.length ? 'この条件に当てはまる投稿はありません' : 'まだ投稿がありません'} text="下の投稿から、探している人を書いてみてください。" />}
      </> : ads === null ? <Text style={styles.lead}>読み込んでいます…</Text> : ads.length ? ads.map((ad) => {
        const state = adTone(ad);
        return (
          <View key={ad.id} style={styles.card}>
            <View style={styles.cardHead}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.meta}>{state.label}　{placementName(ad.placement)}</Text>
                <Text style={styles.title}>{ad.title || '（内容が未入力）'}</Text>
                <Text style={styles.meta}>{ad.startDate} 〜 {ad.endDate}　表示 {ad.viewCount}回　クリック {ad.clickCount}回</Text>
                {state.editable && <View style={styles.adActions}>
                  <Pressable style={styles.adAction} onPress={() => openAdSheet({ editId: ad.id })}><Text style={styles.adActionText}>編集する</Text></Pressable>
                  {state.extendable && <Pressable style={styles.adAction} onPress={() => openAdSheet({ extendId: ad.id })}><Text style={styles.adActionText}>掲載期間を延長する</Text></Pressable>}
                </View>}
                {state.tone === 'past' && state.editable && <Text style={styles.endedNote}>{endedAdEditNote}</Text>}
              </View>
              <Pressable style={styles.more} onPress={() => setMenu({ kind: 'ad', id: ad.id, title: ad.title })} accessibilityRole="button" accessibilityLabel={`${ad.title || '広告'}の操作`}>
                <Text style={styles.moreText}>⋯</Text>
              </Pressable>
            </View>
          </View>
        );
      }) : <EmptyState title="まだ広告を出していません" text="ご自身の掲載は、ここに残ります。" />}
      <Modal transparent animationType="fade" visible={menu !== null} onRequestClose={() => setMenu(null)}>
        <Pressable style={styles.overlay} onPress={() => setMenu(null)}>
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>{menu?.title || '操作'}</Text>
            {menu?.kind === 'request' && <>
              <Pressable style={styles.menuItem} onPress={() => { const id = menu.id; setMenu(null); router.push({ pathname: '/edit-request', params: { id } }); }}><Text style={styles.link}>編集する</Text></Pressable>
              <Pressable style={styles.menuItem} onPress={() => { const id = menu.id; setMenu(null); void copyRequest(id); }}><Text style={styles.link}>URLをコピー</Text></Pressable>
              <Pressable style={styles.menuItem} onPress={() => { const id = menu.id; setMenu(null); confirmRemove(id); }}><Text style={styles.danger}>削除する</Text></Pressable>
            </>}
            {menu?.kind === 'ad' && <>
              {ads?.some((ad) => ad.id === menu.id && adTone(ad).editable) && (
                <Pressable style={styles.menuItem} onPress={() => { const id = menu.id; setMenu(null); openAdSheet({ editId: id }); }}><Text style={styles.link}>編集する</Text></Pressable>
              )}
              {ads?.some((ad) => ad.id === menu.id && adTone(ad).extendable) && (
                <Pressable style={styles.menuItem} onPress={() => { const id = menu.id; setMenu(null); openAdSheet({ extendId: id }); }}><Text style={styles.link}>掲載期間を延長する</Text></Pressable>
              )}
              <Pressable style={styles.menuItem} onPress={() => { setMenu(null); openAdSheet(); }}><Text style={styles.link}>掲載内容を見る</Text></Pressable>
              <Pressable style={styles.menuItem} onPress={() => { const current = menu; setMenu(null); confirmRemoveAd(current.id, current.title); }}><Text style={styles.danger}>削除する</Text></Pressable>
            </>}
            <Pressable style={styles.menuItem} onPress={() => setMenu(null)}><Text style={styles.meta}>閉じる</Text></Pressable>
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Tab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={[styles.tab, selected && styles.tabOn]} onPress={onPress}><Text style={[styles.tabText, selected && styles.tabTextOn]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 20, backgroundColor: '#fff' },
  tabOn: { borderColor: AppColors.blue, backgroundColor: AppColors.blue },
  tabText: { color: '#66758C', fontSize: 13, fontWeight: '700' },
  tabTextOn: { color: '#fff' },
  card: { padding: 14, gap: 6, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  meta: { color: AppColors.muted, fontSize: 12 },
  kind: { color: AppColors.blueDark, fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  requestLink: { flex: 1, gap: 6, minHeight: 48 },
  actions: { flexDirection: 'row', gap: 16 },
  link: { color: AppColors.blue, fontWeight: '800' },
  danger: { color: '#9B3B2F', fontWeight: '800' },
  adActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  adAction: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#B9D4F3', borderRadius: 9, backgroundColor: '#F4F9FF' },
  adActionText: { color: AppColors.blueDark, fontSize: 12, fontWeight: '800' },
  endedNote: { color: '#3A4A63', fontSize: 12, fontWeight: '700', lineHeight: 20, marginTop: 4 },
  more: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: AppColors.ink, fontSize: 22, fontWeight: '800' },
  drafts: { gap: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(21,41,67,0.45)', justifyContent: 'flex-end' },
  menu: { padding: 18, gap: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: '#fff' },
  menuTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  menuItem: { minHeight: 48, justifyContent: 'center' },
});
