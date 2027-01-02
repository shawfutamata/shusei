import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { AdBannerView, HomeRequestCard } from '@/components/cards';
import { Avatar, EmptyState, PrimaryButton, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { FeatureCarousel } from '@/components/social-features';
import { RequestCard } from '@/components/request-card';
import { AppColors } from '@/constants/app';
import { adApi, memberApi, type AdSlot } from '@/lib/api';
import { useAdSheet } from '@/lib/ad-sheet';
import { useBoard } from '@/lib/board-store';
import { mobileAdIntakeAllowed } from '@/lib/mobile-ad-intake';
import { isSafeHttpUrl, splitAdDescriptionLinks } from '@/lib/http-url-text';
import { campaignUntilLabel, orderBannerAds, recommendBoard } from '@/lib/board-view';
import * as SecureStore from 'expo-secure-store';

const panels = [
  { id: 'home', label: 'ホーム' },
  { id: 'recommend', label: 'おすすめ案件' },
  { id: 'members', label: 'おすすめ会員' },
  { id: 'history', label: '閲覧履歴' },
] as const;
type Panel = (typeof panels)[number]['id'];

export default function HomeScreen() {
  const board = useBoard();
  const refreshIfStale = board.refreshIfStale;
  useFocusEffect(useCallback(() => { void refreshIfStale(); }, [refreshIfStale]));
  const [panel, setPanel] = useState<Panel>('home');
  const [visibleCount, setVisibleCount] = useState(8);
  const { openAdSheet } = useAdSheet();
  const [detail, setDetail] = useState<AdSlot | null>(null);
  const [members, setMembers] = useState<{ id: string; displayName: string; company: string; industries: string[]; matchedIndustry: string; avatarUrl?: string }[] | null>(null);
  const [membersError, setMembersError] = useState(false);
  const [memberTry, setMemberTry] = useState(0);
  const recommendation = useMemo(
    () => recommendBoard(board.requests, board.stats?.notifyIndustries ?? [], board.keywords),
    [board.keywords, board.requests, board.stats?.notifyIndustries],
  );
  const banners = useMemo(
    () => orderBannerAds(board.ads, [...(board.stats?.industries ?? []), ...(board.stats?.notifyIndustries ?? [])]),
    [board.ads, board.stats?.industries, board.stats?.notifyIndustries],
  );
  const viewed = board.viewedIds.map((id) => board.requests.find((item) => item.id === id)).filter((item) => item != null);
  const offers = board.threads.filter((thread) => thread.kind !== 'dm' && !thread.offer.mine && thread.unread > 0);
  const campaign = mobileAdIntakeAllowed(board.stats);
  const until = campaignUntilLabel(board.stats?.campaignUntil || '2027-02-28');

  useEffect(() => {
    if (panel !== 'members') return;
    let alive = true;
    memberApi.recommendations().then((result) => { if (alive) setMembers(result.members); }).catch(() => { if (alive) { setMembers([]); setMembersError(true); } });
    return () => { alive = false; };
  }, [memberTry, panel]);

  return (
    <Screen floatingAction header searchBorderless refreshControl={<RefreshControl refreshing={board.refreshing} onRefresh={() => void board.refresh()} />} onScroll={({ nativeEvent }) => {
      if (panel !== 'home') return;
      if (nativeEvent.contentOffset.y + nativeEvent.layoutMeasurement.height < nativeEvent.contentSize.height - 240) return;
      setVisibleCount((current) => Math.min(board.requests.length, current + 8));
    }}>
      <View style={styles.tabs}>
        {panels.map((item) => (
          <Pressable key={item.id} onPress={() => { if (item.id === 'members') setMembersError(false); setPanel(item.id); }} style={[styles.tab, panel === item.id && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: panel === item.id }}>
            <Text style={[styles.tabText, panel === item.id && styles.tabTextOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {panel === 'home' && <>
        {offers.length > 0 && (
          <Pressable style={styles.alert} onPress={() => offers.length === 1 ? router.push({ pathname: '/thread', params: { chat: offers[0].chatId, key: offers[0].key, name: offers[0].partnerName } }) : router.push('/(tabs)/messages')}>
            <View style={styles.alertMark}><Text style={styles.alertMarkText}>✉</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.alertTitle}>オファーが届いています！</Text>
              <Text style={styles.alertText} numberOfLines={1}>{offers.length === 1 ? `${offers[0].partnerName}さんから「${offers[0].title}」へ` : `まだ開いていないオファーが${offers.length}件あります`}</Text>
            </View>
            <Text style={styles.alertGo}>{offers.length === 1 ? '見る' : `${offers.length}件`}</Text>
          </Pressable>
        )}
        <BannerCarousel ads={banners} onAd={(ad) => { adApi.track({ clicks: [ad.id] }).catch(() => undefined); setDetail(ad); }} />
        {campaign && (
          <Pressable style={styles.freeCta} onPress={() => openAdSheet()}>
            <View style={{ flex: 1 }}>
              <Text style={styles.freeTitle}>イベントやサービスを広告で紹介</Text>
              <Text style={styles.freeNote}>{until}まで掲載を受け付けています</Text>
            </View>
            <Text style={styles.freeGo}>›</Text>
          </Pressable>
        )}
        <FeatureCarousel />
        <View style={styles.shelf}>
          <View style={styles.sectionHead}>
            <View><Text style={styles.sectionTitle}>{recommendation.recommendFallback ? '募集中の案件' : 'あなたにおすすめの案件'}</Text><Text style={styles.kicker}>{recommendation.recommended.length ? `${Math.min(recommendation.recommended.length, 10)}件` : 'まだありません'}</Text></View>
            <Pressable onPress={() => recommendation.recommendFallback ? router.push('/search') : setPanel('recommend')}><Text style={styles.more}>もっと見る</Text></Pressable>
          </View>
          {!!recommendation.recommendFallback && <Text style={styles.note}>{board.stats?.notifyIndustries.length || board.keywords.collaboration.length || board.keywords.customer.length ? '条件に合う、ほかの会員の募集中の案件はまだありません。かわりに募集中のものを並べています。' : '業種やキーワードを登録すると、関係のある案件がここに並びます。'}</Text>}
          {recommendation.recommended.length ? <View style={styles.listingGrid}>{recommendation.recommended.slice(0, 10).map((item) => (
            <HomeRequestCard key={item.id} grid item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} />
          ))}</View> : <View style={styles.emptyRow}><Text style={styles.emptyHeart}>♡</Text><View style={{ flex: 1 }}><Text style={styles.emptyTitle}>{recommendation.ownMatching > 0 ? 'いまは、ご自身の投稿だけです' : 'まだ募集中の案件がありません'}</Text><Text style={styles.note}>ほかの会員が案件を投稿すると、ここに並びます。</Text></View><Pressable onPress={() => recommendation.recommendFallback ? router.push('/search') : setPanel('recommend')}><Text style={styles.more}>探してみる</Text></Pressable></View>}
          {recommendation.recommended.length > 10 ? <Pressable onPress={() => recommendation.recommendFallback ? router.push('/search') : setPanel('recommend')}><Text style={styles.more}>もっと見る</Text></Pressable> : null}
        </View>
        <Shelf title="閲覧履歴" count={viewed.length} emptyTitle="まだ閲覧履歴がありません" emptyText="案件を開くと、ここからすぐ見返せます。" onMore={() => setPanel('history')}>
          {viewed.map((item) => (
            <HomeRequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} />
          ))}
        </Shelf>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>案件一覧</Text><Text style={styles.count}>{board.requests.length}件</Text></View>
        <View style={styles.listingGrid}>
          {board.requests.slice(0, visibleCount).map((item) => (
            <HomeRequestCard key={item.id} grid item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} />
          ))}
        </View>
        {visibleCount < board.requests.length ? <Text style={styles.note}>下へ進むと、続きの案件が表示されます。</Text> : null}
      </>}

      {panel === 'recommend' && <>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>おすすめ案件</Text><Text style={styles.count}>{recommendation.recommendedAll.length}件</Text></View>
        <Text style={styles.lead}>{board.stats?.notifyIndustries.length || board.keywords.collaboration.length || board.keywords.customer.length ? '登録した業種やキーワードに合う、ほかの会員の募集中の案件です。' : '業種やキーワードを登録すると、関連する案件がここに表示されます。'}</Text>
        <PrimaryButton label="キーワードを登録・変更" onPress={() => router.push('/keywords')} />
        <PrimaryButton label="おすすめ業種を設定" onPress={() => router.push('/profile-edit')} />
        {recommendation.recommendedAll.length ? recommendation.recommendedAll.map((item) => (
          <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} />
        )) : <EmptyState title={board.stats?.notifyIndustries.length || board.keywords.collaboration.length || board.keywords.customer.length ? '条件に合う募集中の案件はまだありません' : '業種やキーワードを登録してください'} text="すべての案件から探せます。" action={<PrimaryButton label="すべての案件を探す" onPress={() => router.push('/search')} />} />}
      </>}

      {panel === 'members' && (
        <View style={styles.shelf}>
          <View style={styles.sectionHead}>
            <View><Text style={styles.sectionTitle}>おすすめの会員</Text><Text style={styles.kicker}>選んだ業種で活動している会員</Text></View>
            <Pressable onPress={() => router.push('/profile-edit')}><Text style={styles.more}>業種を設定</Text></Pressable>
          </View>
          {members === null && !membersError ? <Text style={styles.lead}>読み込んでいます…</Text> : null}
          {membersError ? <EmptyState title="おすすめの会員を読み込めませんでした" text="" action={<PrimaryButton label="再試行" onPress={() => { setMembersError(false); setMemberTry((value) => value + 1); }} />} /> : null}
          {members && !membersError && !(board.stats?.notifyIndustries.length) ? <Text style={styles.note}>「おすすめに出したい業種」を選ぶと、その業種の会員がここに表示されます。</Text> : null}
          {members && !members.length && !membersError && !!board.stats?.notifyIndustries.length ? <Text style={styles.note}>選んだ業種に該当する会員はまだいません。</Text> : null}
          {members?.map((member) => (
            <Pressable key={member.id} style={styles.member} onPress={() => router.push({ pathname: '/member/[id]', params: { id: member.id } })}>
              <Avatar path={member.avatarUrl} name={member.displayName} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.memberName}>{member.displayName}</Text>
                <Text style={styles.memberMeta}>{member.company || '会社名未設定'}</Text>
                <Text style={styles.memberMeta}>{member.industries.join('・')}</Text>
                <Text style={styles.memberWhy}>おすすめ理由：選んだ「{member.matchedIndustry}」に一致</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}

      {panel === 'history' && <>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>閲覧履歴</Text><Text style={styles.count}>{viewed.length}件</Text></View>
        {viewed.length ? viewed.map((item) => (
          <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} />
        )) : <EmptyState title="まだ閲覧履歴がありません" text="この端末で開いた案件が表示されます。" action={<PrimaryButton label="案件を探す" onPress={() => router.push('/search')} />} />}
      </>}

      {!!board.error && <Pressable onPress={() => void board.refresh()} accessibilityRole="button"><Text style={styles.error}>{board.error} 再試行</Text></Pressable>}
      {!!board.messageError && <Pressable onPress={() => void board.refresh()} accessibilityRole="button"><Text style={styles.error}>未読の状態を確認できません。再試行</Text></Pressable>}
      {!!board.keywordError && <Pressable onPress={() => void board.refresh()} accessibilityRole="button"><Text style={styles.error}>おすすめ設定を確認できません。再試行</Text></Pressable>}
      {detail && <AdDetail ad={detail} onClose={() => setDetail(null)} />}
    </Screen>
  );
}

function openRequest(board: { rememberView: (id: string) => Promise<void> }, id: string) {
  void board.rememberView(id);
  router.push({ pathname: '/request/[id]', params: { id } });
}

function BannerCarousel({ ads, onAd }: { ads: AdSlot[]; onAd: (ad: AdSlot) => void }) {
  const { width } = useWindowDimensions();
  const slides = ads.length;
  const [index, setIndex] = useState(0);
  const activeIndex = slides ? Math.min(index, slides - 1) : 0;
  const bannerWidth = width - 32;
  const scroller = useRef<ScrollView>(null);
  const paused = useRef(false);
  useEffect(() => {
    if (slides < 2) return;
    const timer = setInterval(() => {
      if (paused.current) return;
      setIndex((current) => {
        const next = (Math.min(current, slides - 1) + 1) % slides;
        scroller.current?.scrollTo({ x: next * bannerWidth, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(timer);
  }, [bannerWidth, slides]);
  useEffect(() => {
    if (index === activeIndex) return;
    scroller.current?.scrollTo({ x: activeIndex * bannerWidth, animated: false });
    const reset = setTimeout(() => setIndex(activeIndex), 0);
    return () => clearTimeout(reset);
  }, [activeIndex, bannerWidth, index]);
  useEffect(() => {
    const ad = ads[activeIndex];
    if (!ad) return;
    const today = new Date().toISOString().slice(0, 10);
    SecureStore.getItemAsync('tasuki-ad-seen-v1').then((raw) => {
      let saved: { date?: string; ids?: string[] } = {};
      try { saved = raw ? JSON.parse(raw) as { date?: string; ids?: string[] } : {}; } catch { saved = {}; }
      const ids = saved.date === today && Array.isArray(saved.ids) ? saved.ids : [];
      if (ids.includes(ad.id)) return;
      SecureStore.setItemAsync('tasuki-ad-seen-v1', JSON.stringify({ date: today, ids: [...ids, ad.id] })).catch(() => undefined);
      adApi.track({ views: [ad.id] }).catch(() => undefined);
    }).catch(() => undefined);
  }, [ads, activeIndex]);
  if (!slides) return null;
  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={slides > 1}
        onScrollBeginDrag={() => { paused.current = true; }}
        onMomentumScrollEnd={(event) => {
          const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(bannerWidth, 1));
          setIndex(Math.max(0, Math.min(slides - 1, next)));
          paused.current = false;
        }}
      >
        {ads.map((ad) => (
          <View key={ad.id} style={{ width: bannerWidth }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`広告の詳細：${ad.title || ad.memberCompany || ad.memberName}`} onPress={() => onAd(ad)} style={{ width: bannerWidth }}>
              <AdBannerView title={ad.title} description={ad.description} imageUrl={ad.imageUrl} by={ad.memberCompany || ad.memberName} />
            </Pressable>
          </View>
        ))}
      </ScrollView>
      {slides > 1 && <View style={styles.dots}>
        {Array.from({ length: slides }, (_, dot) => (
          <Pressable key={dot} onPress={() => { setIndex(dot); scroller.current?.scrollTo({ x: dot * bannerWidth, animated: true }); }} style={[styles.dot, dot === activeIndex && styles.dotOn]} accessibilityLabel={`${dot + 1}枚目`} />
        ))}
      </View>}
    </View>
  );
}

function Shelf({ title, count, note, emptyTitle, emptyText, onMore, children }: { title: string; count: number; note?: string; emptyTitle: string; emptyText: string; onMore: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.shelf}>
      <View style={styles.sectionHead}>
        <View><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.kicker}>{count ? `${count}件` : 'まだありません'}</Text></View>
        <Pressable onPress={onMore}><Text style={styles.more}>もっと見る</Text></Pressable>
      </View>
      {!!note && <Text style={styles.note}>{note}</Text>}
      {count ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>{children}</ScrollView> : (
        <View style={styles.emptyRow}><Text style={styles.emptyHeart}>♡</Text><View style={{ flex: 1 }}><Text style={styles.emptyTitle}>{emptyTitle}</Text><Text style={styles.note}>{emptyText}</Text></View><Pressable onPress={onMore}><Text style={styles.more}>探してみる</Text></Pressable></View>
      )}
    </View>
  );
}

function LinkifiedAdDescription({ text }: { text: string }) {
  return (
    <Text style={styles.lead}>
      {splitAdDescriptionLinks(text).map((part, index) => part.kind === 'url'
        ? <Text key={`link-${index}`} style={styles.adDescriptionLink} accessibilityRole="link" onPress={() => {
            if (!isSafeHttpUrl(part.value)) return;
            void Linking.openURL(part.value).catch(() => Alert.alert('リンクを開けませんでした'));
          }}>{part.label}</Text>
        : part.value)}
    </Text>
  );
}

function AdDetail({ ad, onClose }: { ad: AdSlot; onClose: () => void }) {
  const company = ad.memberCompany || ad.memberName;
  const site = ad.linkUrl?.trim();
  return (
    <BottomSheet title="広告の詳細" onClose={onClose}>
      <Text style={styles.kicker}>PR · {company}</Text>
      {!!ad.imageUrl && <RemoteImage path={ad.imageUrl} style={styles.detailImage} contentFit="contain" alt={`${ad.title || company}の広告画像`} />}
      <Text style={styles.sectionTitle}>{ad.title || 'こんな人を探しています'}</Text>
      <Text style={styles.note}>掲載期間　{ad.startDate.replace(/-/g, '/')} 〜 {ad.endDate.replace(/-/g, '/')}</Text>
      {!!ad.description && <LinkifiedAdDescription text={ad.description} />}
      <Pressable style={styles.detailAction} accessibilityRole="link" onPress={() => { onClose(); router.push({ pathname: '/member/[id]', params: { id: ad.memberId } }); }}><Text style={styles.more}>{ad.memberName}・プロフィールを見る ›</Text></Pressable>
      {!!site && /^https?:\/\//i.test(site) && <Pressable style={styles.detailAction} accessibilityRole="link" onPress={() => void Linking.openURL(site).catch(() => Alert.alert('広告主のサイトを開けませんでした'))}><Text style={styles.more}>広告主のサイトを開く</Text><Text style={styles.note}>{site.replace(/^https?:\/\//i, '')}</Text></Pressable>}
      {ad.mine ? <Text style={styles.note}>ご自身の広告です。</Text> : <PrimaryButton label="この広告にオファー" onPress={() => { onClose(); router.push({ pathname: '/offer', params: { adId: ad.id } }); }} />}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 3, padding: 3, borderWidth: 1, borderColor: '#DCE7F3', borderRadius: 12, backgroundColor: '#F1F6FC' },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  tabOn: { backgroundColor: '#0F5FC4' },
  tabText: { color: '#3D5067', fontSize: 11, fontWeight: '700', textAlign: 'center' },
  tabTextOn: { color: '#fff' },
  alert: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 15, backgroundColor: AppColors.blue },
  alertMark: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.22)' },
  alertMarkText: { color: '#fff', fontSize: 18 },
  alertTitle: { color: '#fff', fontSize: 15, fontWeight: '900' },
  alertText: { color: 'rgba(255,255,255,0.9)', fontSize: 11, fontWeight: '700' },
  alertGo: { paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden', borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff', fontSize: 11, fontWeight: '900' },
  dots: { height: 27, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 },
  dot: { width: 7, height: 7, borderRadius: 7, backgroundColor: '#C8D2E1' },
  dotOn: { width: 23, backgroundColor: AppColors.accent },
  freeCta: { minHeight: 72, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 15, backgroundColor: AppColors.accent },
  freeTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  freeNote: { marginTop: 4, color: 'rgba(255,255,255,0.88)', fontSize: 11, fontWeight: '800' },
  freeGo: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.22)', color: '#fff', fontSize: 18, fontWeight: '900', textAlign: 'center', lineHeight: 30 },
  shelf: { gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: '#1C2B45', fontSize: 21, fontWeight: '900' },
  adDescriptionLink: { color: AppColors.blue, textDecorationLine: 'underline', fontWeight: '800' },
  kicker: { marginTop: 2, color: '#8A97AA', fontSize: 11, fontWeight: '800' },
  more: { color: '#1478D6', fontSize: 13, fontWeight: '900' },
  count: { color: '#8A97AA', fontSize: 13, fontWeight: '800' },
  note: { padding: 9, borderRadius: 11, backgroundColor: '#EEF5FF', color: '#4A5A72', fontSize: 11, fontWeight: '700', lineHeight: 18 },
  row: { gap: 11 },
  emptyRow: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, backgroundColor: '#fff' },
  emptyHeart: { color: '#C5D0DE', fontSize: 22 },
  emptyTitle: { color: AppColors.ink, fontSize: 14, fontWeight: '800' },
  lead: { color: '#30425F', fontSize: 14, lineHeight: 22 },
  listingGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  genre: { width: '25%', alignItems: 'center', gap: 4, marginBottom: 14 },
  genreIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  genreName: { color: '#2A3952', fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  genreCount: { color: AppColors.muted, fontSize: 10 },
  member: { padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  memberName: { color: '#1D2B45', fontSize: 14, fontWeight: '800' },
  memberMeta: { marginTop: 2, color: '#7B8A9E', fontSize: 11, fontWeight: '700' },
  memberWhy: { marginTop: 4, color: '#0F5FC4', fontSize: 11, fontWeight: '800' },
  error: { color: '#9B3B2F', fontSize: 13 },
  detailImage: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#F1F6FC', borderRadius: 9 },
  detailAction: { minHeight: 46, justifyContent: 'center', gap: 4 },
});
