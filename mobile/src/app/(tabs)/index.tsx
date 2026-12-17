import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Dimensions, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState, PrimaryButton, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { RequestCard } from '@/components/request-card';
import { AppColors, industryGroups } from '@/constants/app';
import { industryCatalog, matchesIndustry } from '@/constants/industries';
import { adApi, memberApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { orderBannerAds, recommendBoard } from '@/lib/board-view';
import * as SecureStore from 'expo-secure-store';

const width = Dimensions.get('window').width;
const panels = [
  { id: 'home', label: 'ホーム' },
  { id: 'recommend', label: 'おすすめ案件' },
  { id: 'members', label: 'おすすめ会員' },
  { id: 'history', label: '閲覧履歴' },
] as const;

type Panel = (typeof panels)[number]['id'];

export default function HomeScreen() {
  const board = useBoard();
  const [panel, setPanel] = useState<Panel>('home');
  const [members, setMembers] = useState<{ id: string; displayName: string; company: string; industries: string[]; matchedIndustry: string }[] | null>(null);
  const [membersNote, setMembersNote] = useState('');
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

  useEffect(() => {
    if (panel !== 'members') return;
    memberApi.recommendations().then((result) => {
      setMembers(result.members);
      setMembersNote(result.configured ? '' : 'おすすめに出したい業種を登録すると、その業種の会員が並びます。');
    }).catch(() => setMembersNote('おすすめの会員を読み込めませんでした。'));
  }, [panel]);

  return (
    <Screen header>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {panels.map((item) => (
          <Pressable key={item.id} onPress={() => setPanel(item.id)} style={[styles.tab, panel === item.id && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: panel === item.id }}>
            <Text style={[styles.tabText, panel === item.id && styles.tabTextOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {panel === 'home' && <>
        {offers.length > 0 && (
          <Pressable style={styles.alert} onPress={() => offers.length === 1 ? router.push({ pathname: '/thread', params: { chat: offers[0].chatId, key: offers[0].key, name: offers[0].partnerName } }) : router.push('/(tabs)/messages')}>
            <Text style={styles.alertTitle}>オファーが届いています</Text>
            <Text style={styles.alertText}>{offers.length === 1 ? `${offers[0].partnerName}さんから「${offers[0].title}」へ` : `まだ開いていないオファーが${offers.length}件あります`}</Text>
          </Pressable>
        )}
        <BannerCarousel ads={banners} />
        <Shelf title={recommendation.recommendFallback ? '募集中の案件' : 'あなたにおすすめの案件'} note={recommendation.recommendFallback ? (board.stats?.notifyIndustries.length || board.keywords.collaboration.length || board.keywords.customer.length ? '条件に合う、ほかの会員の募集中の案件はまだありません。かわりに募集中のものを並べています。' : '業種やキーワードを登録すると、関係のある案件がここに並びます。') : ''} onMore={() => setPanel('recommend')}>
          {recommendation.recommended.length ? recommendation.recommended.slice(0, 4).map((item) => (
            <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />
          )) : <EmptyState title={recommendation.ownMatching > 0 ? 'いまは、ご自身の投稿だけです' : 'まだ募集中の案件がありません'} text="ほかの会員が案件を投稿すると、ここに並びます。" />}
        </Shelf>
        <Shelf title="閲覧履歴" onMore={() => setPanel('history')}>
          {viewed.length ? viewed.slice(0, 2).map((item) => (
            <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />
          )) : <EmptyState title="まだ閲覧履歴がありません" text="案件を開くと、ここからすぐ見返せます。" />}
        </Shelf>
        <View style={styles.sectionHead}><Text style={styles.sectionTitle}>ジャンル別の案件検索</Text><Pressable onPress={() => router.push('/search')}><Text style={styles.more}>すべて見る</Text></Pressable></View>
        <View style={styles.grid}>{industryCatalog.map((group) => {
          const icon = industryGroups.find(([name]) => name === group.name)?.[1] ?? 'ellipsis-horizontal';
          const count = board.requests.filter((item) => matchesIndustry(item.industryTags, group.name)).length;
          return (
            <Pressable key={group.name} style={styles.genre} onPress={() => router.push({ pathname: '/search', params: { industry: group.name } })}>
              <View style={styles.genreIcon}><Ionicons name={icon} size={22} color={AppColors.blue} /></View>
              <Text style={styles.genreName}>{group.name}</Text>
              <Text style={styles.genreCount}>{count}件</Text>
            </Pressable>
          );
        })}</View>
      </>}

      {panel === 'recommend' && <>
        <Text style={styles.lead}>{board.stats?.notifyIndustries.length || board.keywords.collaboration.length || board.keywords.customer.length ? '登録した業種やキーワードに合う、ほかの会員の募集中の案件です。' : '業種やキーワードを登録すると、関連する案件がここに表示されます。'}</Text>
        <PrimaryButton label="キーワードを登録・変更" onPress={() => router.push('/keywords')} />
        <PrimaryButton label="おすすめ業種を設定" onPress={() => router.push('/profile-edit')} />
        {recommendation.recommendedAll.length ? recommendation.recommendedAll.map((item) => (
          <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />
        )) : <EmptyState title="条件に合う募集中の案件はまだありません" text="すべての案件から探せます。" action={<PrimaryButton label="案件を探す" onPress={() => router.push('/search')} />} />}
      </>}

      {panel === 'members' && <>
        <Text style={styles.lead}>選んだ業種で活動している会員です。</Text>
        <PrimaryButton label="おすすめ業種を設定" onPress={() => router.push('/profile-edit')} />
        {membersNote ? <EmptyState title="おすすめの会員" text={membersNote} /> : null}
        {(members ?? []).map((member) => (
          <Pressable key={member.id} style={styles.member} onPress={() => router.push({ pathname: '/member/[id]', params: { id: member.id } })}>
            <View style={{ flex: 1 }}><Text style={styles.memberName}>{member.displayName}</Text><Text style={styles.memberMeta}>{member.company}</Text><Text style={styles.memberMeta}>{member.matchedIndustry}</Text></View>
            <Ionicons name="chevron-forward" size={18} color="#8C98AA" />
          </Pressable>
        ))}
        {members && !members.length && !membersNote && <EmptyState title="該当する会員はまだいません" text="おすすめ業種を変えると、別の会員が並びます。" />}
      </>}

      {panel === 'history' && <>
        <Text style={styles.lead}>{viewed.length}件</Text>
        {viewed.length ? viewed.map((item) => (
          <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => openRequest(board, item.id)} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />
        )) : <EmptyState title="まだ閲覧履歴がありません" text="この端末で開いた案件が表示されます。" action={<PrimaryButton label="案件を探す" onPress={() => router.push('/search')} />} />}
      </>}
      {!!board.error && <Text style={styles.error}>{board.error}</Text>}
    </Screen>
  );
}

function openRequest(board: { rememberView: (id: string) => Promise<void> }, id: string) {
  void board.rememberView(id);
  router.push({ pathname: '/request/[id]', params: { id } });
}

function BannerCarousel({ ads }: { ads: { id: string; title: string; description: string; imageUrl: string; linkUrl: string; memberCompany: string; memberName: string }[] }) {
  const [index, setIndex] = useState(0);
  const bannerWidth = width - 32;
  useEffect(() => {
    if (ads.length < 2) return;
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % ads.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [ads.length]);
  useEffect(() => {
    const ad = ads[index];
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
  }, [ads, index]);
  if (!ads.length) {
    return (
      <Pressable style={styles.plainBanner} onPress={() => router.push('/search')}>
        <Text style={styles.plainKicker}>仕事の掲示板</Text>
        <Text style={styles.plainTitle}>募集中の案件を見る</Text>
        <Text style={styles.plainText}>仕事を出す投稿と、仕事を探す投稿が並びます。</Text>
      </Pressable>
    );
  }
  const ad = ads[Math.min(index, ads.length - 1)];
  return (
    <View>
      <Pressable onPress={() => { adApi.track({ clicks: [ad.id] }).catch(() => undefined); if (ad.linkUrl) Linking.openURL(ad.linkUrl).catch(() => undefined); }}>
        <View style={[styles.banner, { width: bannerWidth }]}>
          {!!ad.imageUrl && <RemoteImage path={ad.imageUrl} style={StyleSheet.absoluteFill} alt="" />}
          <View style={styles.bannerShade} />
          <Text style={styles.pr}>PR　{ad.memberCompany || ad.memberName}</Text>
          <Text style={styles.bannerTitle} numberOfLines={3}>{ad.title}</Text>
          {!!ad.description && <Text style={styles.bannerText} numberOfLines={2}>{ad.description}</Text>}
        </View>
      </Pressable>
      {ads.length > 1 && (
        <View style={styles.dots}>
          {ads.map((item, dot) => <Pressable key={item.id} onPress={() => setIndex(dot)} style={[styles.dot, dot === index && styles.dotOn]} accessibilityLabel={`${dot + 1}枚目`} />)}
        </View>
      )}
    </View>
  );
}

function Shelf({ title, note, onMore, children }: { title: string; note?: string; onMore?: () => void; children: React.ReactNode }) {
  return <View style={styles.shelf}><View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{onMore && <Pressable onPress={onMore}><Text style={styles.more}>もっと見る</Text></Pressable>}</View>{!!note && <Text style={styles.note}>{note}</Text>}{children}</View>;
}

const styles = StyleSheet.create({
  tabs: { gap: 8, paddingBottom: 4 },
  tab: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: AppColors.blue },
  tabText: { color: '#66758C', fontSize: 14, fontWeight: '700' },
  tabTextOn: { color: AppColors.blue, fontWeight: '800' },
  alert: { padding: 14, gap: 4, borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 12, backgroundColor: '#F3F8FF' },
  alertTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  alertText: { color: '#315A91', fontSize: 13, lineHeight: 20 },
  banner: { aspectRatio: 3 / 2, overflow: 'hidden', justifyContent: 'flex-end', padding: 16, borderRadius: 16, backgroundColor: AppColors.blueDark },
  bannerShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,22,45,0.42)' },
  pr: { color: '#fff', fontSize: 11, fontWeight: '800' },
  bannerTitle: { marginTop: 6, color: '#fff', fontSize: 20, lineHeight: 28, fontWeight: '800' },
  bannerText: { marginTop: 4, color: '#DCE9FB', fontSize: 13, lineHeight: 19 },
  plainBanner: { padding: 18, gap: 6, borderRadius: 16, backgroundColor: AppColors.blueDark },
  plainKicker: { color: '#D6E7FF', fontSize: 12, fontWeight: '800' },
  plainTitle: { color: '#fff', fontSize: 22, fontWeight: '800' },
  plainText: { color: '#E4EEF9', fontSize: 14, lineHeight: 22 },
  dots: { height: 24, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 7, backgroundColor: '#C8D2E1' },
  dotOn: { width: 22, backgroundColor: AppColors.blue },
  shelf: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  more: { color: AppColors.blue, fontSize: 13, fontWeight: '800' },
  note: { color: AppColors.muted, fontSize: 13, lineHeight: 20 },
  lead: { color: '#30425F', fontSize: 14, lineHeight: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  genre: { width: '25%', alignItems: 'center', gap: 4, marginBottom: 14 },
  genreIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 14, backgroundColor: '#fff' },
  genreName: { color: '#2A3952', fontSize: 11, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  genreCount: { color: AppColors.muted, fontSize: 10 },
  member: { minHeight: 72, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  memberName: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  memberMeta: { marginTop: 2, color: AppColors.muted, fontSize: 12 },
  error: { color: '#9B3B2F', fontSize: 13 },
});
