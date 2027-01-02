import { membershipFeatures } from '@/lib/membership-plan';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, ChoicePicker, EmptyState, Screen } from '@/components/chrome';
import { RemoteImage } from '@/components/remote-image';
import { RequestCard } from '@/components/request-card';
import { regions } from '@/constants/areas';
import { AppColors } from '@/constants/app';
import { budgetBands } from '@/constants/budget-options';
import { getIndustryGroup, industryCatalog } from '@/constants/industries';
import { adApi, memberApi, type AdSlot, type MemberCard } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { adDescriptionPreview } from '@/lib/http-url-text';
import { matchesRequestKeyword, scoreRequestKeyword } from '@/lib/board-search';
import { filterBoard, pickListAds, workIntentFor, workIntentKeys, workIntentOptions, type WorkIntent } from '@/lib/board-view';

function rankKeywordMatches<T extends Parameters<typeof scoreRequestKeyword>[0]>(items: T[], keyword: string) {
  if (!keyword.trim()) return items;
  return [...items].sort((a, b) => scoreRequestKeyword(b, keyword) - scoreRequestKeyword(a, keyword));
}

export default function SearchScreen() {
  const params = useLocalSearchParams<{ industry?: string; mode?: string }>();
  const board = useBoard();
  const [mode, setMode] = useState<'requests' | 'members'>(params.mode === 'members' ? 'members' : 'requests');
  const [intent, setIntent] = useState<'all' | WorkIntent>('all');
  const [status, setStatus] = useState<'open' | 'closed' | 'all'>('open');
  const [area, setArea] = useState('all');
  const requestedIndustry = params.industry || 'all';
  const [industry, setIndustry] = useState(requestedIndustry);
  const [seenIndustry, setSeenIndustry] = useState(requestedIndustry);
  const [budget, setBudget] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [memberFiltersOpen, setMemberFiltersOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [requestKeyword, setRequestKeyword] = useState('');
  const [prefecture, setPrefecture] = useState('all');
  const [memberIndustry, setMemberIndustry] = useState('all');
  const [memberRetry, setMemberRetry] = useState(0);
  const memberQueryKey = JSON.stringify([keyword, memberIndustry, prefecture, memberRetry]);
  const [memberResult, setMemberResult] = useState<{ key: string; members: MemberCard[] | null; error: string } | null>(null);
  const members = memberResult?.key === memberQueryKey ? memberResult.members : null;
  const memberError = memberResult?.key === memberQueryKey ? memberResult.error : '';
  if (requestedIndustry !== seenIndustry) {
    setSeenIndustry(requestedIndustry);
    setIndustry(requestedIndustry);
  }

  const canBudget=membershipFeatures({level:board.stats?.level??1,paid:board.stats?.paid??false}).canFilterBudget;
  const effectiveBudget=canBudget?budget:'all';
  const filtered = useMemo(() => {
    const next = filterBoard(board.requests, { status, intent, budget:effectiveBudget, area, industry });
    return {
      ...next,
      shown: rankKeywordMatches(next.shown.filter((item) => matchesRequestKeyword(item, requestKeyword)), requestKeyword),
      statusMatched: next.statusMatched.filter((item) => matchesRequestKeyword(item, requestKeyword)),
    };
  }, [area, board.requests, effectiveBudget, industry, intent, requestKeyword, status]);
  const listAds = useMemo(
    () => pickListAds(board.ads, [...(board.stats?.industries ?? []), ...(board.stats?.notifyIndustries ?? [])], industry),
    [board.ads, board.stats?.industries, board.stats?.notifyIndustries, industry],
  );
  const activeFilters = [status !== 'open', area !== 'all', industry !== 'all', effectiveBudget !== 'all', requestKeyword.trim() !== ''].filter(Boolean).length;
  const memberFilterCount = [keyword.trim() !== '', prefecture !== 'all', memberIndustry !== 'all'].filter(Boolean).length;
  const memberGroup = getIndustryGroup(memberIndustry);

  useEffect(() => {
    if (mode !== 'members') return;
    const controller = new AbortController();
    let alive = true;
    const timer = setTimeout(() => {
      memberApi.search({ q: keyword, industry: memberIndustry, prefecture }, controller.signal)
        .then((result) => { if (alive) setMemberResult({ key: memberQueryKey, members: result.members, error: '' }); })
        .catch((cause) => { if (alive) setMemberResult({ key: memberQueryKey, members: null, error: cause instanceof Error ? cause.message : '会員を読み込めませんでした。' }); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); controller.abort(); };
  }, [keyword, memberIndustry, memberQueryKey, mode, prefecture]);

  const areaOptions = [
    { value: 'all', label: '全国' },
    ...regions.flatMap((region) => [
      { value: `region:${region.name}`, label: `${region.name}すべて` },
      ...region.prefectures.map((prefectureName) => ({ value: `pref:${prefectureName}`, label: prefectureName })),
    ]),
  ];
  const industryOptions = [{ value: 'all', label: 'すべての業種' }, ...industryCatalog.map((group) => ({ value: group.name, label: group.name }))];
  const childGroup = getIndustryGroup(industry);

  return (
    <Screen header searchActive>
      {guide && <View style={styles.guide}>
        <View style={styles.guideHead}>
          <Text style={styles.adTitle}>投稿の種類</Text>
          <Pressable style={styles.guideClose} onPress={() => setGuide(false)} accessibilityRole="button" accessibilityLabel="説明を隠す"><Text style={styles.guideCloseText}>×</Text></Pressable>
        </View>
        <Text style={styles.lead}>頼む側か、サービスを提供する側かで選んでください。</Text>
        {workIntentKeys.map((key) => <Text key={key} style={styles.lead}><Text style={{ fontWeight: '900' }}>{workIntentOptions[key].label}</Text>{`　${workIntentOptions[key].detail}　例：${workIntentOptions[key].example}`}</Text>)}
        <Pressable style={styles.hideBtn} onPress={() => setGuide(false)} accessibilityRole="button"><Text style={styles.hideBtnText}>隠す</Text></Pressable>
      </View>}
      <View style={styles.modes}>
        <Mode label="仕事を探す" selected={mode === 'requests'} onPress={() => setMode('requests')} />
        <Mode label="人を探す" selected={mode === 'members'} onPress={() => setMode('members')} />
      </View>
      {mode === 'members' ? <>
        <Text style={styles.count}>{memberError ? '再試行が必要です' : members ? `${members.length}人` : '読み込んでいます'}</Text>
        <Text style={styles.lead}>名前・会社・業種・紹介文などで会員を探せます。押すと、その方のプロフィールといま出している案件が見られます。そのままメッセージも送れます。</Text>
        <TextInput value={keyword} onChangeText={setKeyword} placeholder="名前・会社・業種・紹介文・読み" placeholderTextColor="#8A97AB" style={styles.input} accessibilityLabel="人をキーワードで探す" />
        <Pressable onPress={() => setMemberFiltersOpen((open) => !open)} style={styles.filterToggle}><Text style={styles.filterToggleText}>絞り込む{memberFilterCount > 0 ? `（${memberFilterCount}）` : ''}</Text></Pressable>
        {memberFiltersOpen && <>
          <ChoicePicker label="エリア" value={prefecture} onChange={setPrefecture} options={[{ value: 'all', label: '全国' }, ...regions.flatMap((region) => region.prefectures.map((name) => ({ value: name, label: name })))]} />
          <ChoicePicker label="業種" value={memberGroup && memberIndustry !== 'all' ? memberGroup.name : memberIndustry} onChange={setMemberIndustry} options={[{ value: 'all', label: 'すべての業種' }, ...industryCatalog.flatMap((group) => [{ value: group.name, label: `${group.name}すべて` }, ...group.children.map((child) => ({ value: child, label: child }))])]} />
          {memberFilterCount > 0 && <Pressable onPress={() => { setKeyword(''); setPrefecture('all'); setMemberIndustry('all'); }}><Text style={styles.messageText}>条件をクリア</Text></Pressable>}
        </>}
        {memberError ? <Pressable onPress={() => setMemberRetry((value) => value + 1)} accessibilityRole="button"><Text style={styles.messageText}>{memberError} 再試行</Text></Pressable> : members === null ? <Text style={styles.lead}>読み込んでいます…</Text> : members.length ? members.map((member) => (
          <View key={member.id} style={styles.member}>
            <Pressable style={{ flex: 1, flexDirection: 'row', gap: 10 }} onPress={() => router.push({ pathname: '/member/[id]', params: { id: member.id } })}>
              <Avatar path={member.avatarUrl} name={member.displayName} size={44} />
              <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{member.displayName}{member.mine ? '（あなた）' : ''}</Text>
              <Text style={styles.memberMeta}>{[member.positionTitle, member.company || '会社名未設定'].filter(Boolean).join('｜')}</Text>
              <Text style={styles.memberMeta}>{[...member.industries, member.businessArea].filter(Boolean).join('  ')}</Text>
              <Text style={styles.memberMeta}>{member.openRequests > 0 ? `案件 ${member.openRequests}件` : '案件 0件'}</Text>
              </View>
            </Pressable>
            {!member.mine && <Pressable style={styles.message} onPress={() => router.push({ pathname: '/thread', params: { chat: `dm:${member.id}`, name: member.displayName } })}><Text style={styles.messageText}>メッセージを送る</Text></Pressable>}
          </View>
        )) : <EmptyState title="条件に合う方が見つかりません" text="絞り込みを外すと、ほかの会員が並びます。" />}
      </> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={styles.count}>{industry === 'all' ? '仕事の掲示板' : industry}　{filtered.shown.length}件</Text><Pressable style={styles.info} onPress={() => setGuide((open) => !open)} accessibilityRole="button" accessibilityLabel={guide ? '投稿の種類の説明を隠す' : '仕事を出す・仕事を探すの違いを見る'} accessibilityState={{ expanded: guide }}><Text style={styles.infoText}>i</Text></Pressable></View>
        <ScrollViewRow>
          <FilterChip label="すべて" count={filtered.statusMatched.length} selected={intent === 'all'} onPress={() => setIntent('all')} />
          {workIntentKeys.map((key) => <FilterChip key={key} label={workIntentOptions[key].label} count={filtered.statusMatched.filter((item) => workIntentFor(item.workIntent) === key).length} selected={intent === key} onPress={() => setIntent(key)} />)}
        </ScrollViewRow>
        <TextInput value={requestKeyword} onChangeText={setRequestKeyword} placeholder="タイトル・本文・キーワード・業種・エリア・投稿者" placeholderTextColor="#8A97AB" style={styles.input} accessibilityLabel="投稿をキーワードで探す" />
        <Pressable onPress={() => setFiltersOpen((open) => !open)} style={styles.filterToggle}><Text style={styles.filterToggleText}>絞り込む{activeFilters > 0 ? `（${activeFilters}）` : ''}</Text></Pressable>
        {filtersOpen && <>
          <ChoicePicker label="募集状況" value={status} onChange={(value) => setStatus(value as typeof status)} options={[{ value: 'open', label: '募集中' }, { value: 'closed', label: '募集終了' }, { value: 'all', label: 'すべて' }]} />
          <ChoicePicker label="エリア" value={area} onChange={setArea} options={areaOptions} />
          <ChoicePicker label="業種" value={childGroup && industry !== 'all' ? childGroup.name : industry} onChange={setIndustry} options={industryOptions} />
          <ChoicePicker label={canBudget ? '案件の予算' : '案件の予算（有料会員向け）'} value={canBudget ? budget : 'all'} onChange={(value) => { if (canBudget) setBudget(value); }} options={[{ value: 'all', label: 'すべての予算' }, ...Object.entries(budgetBands).map(([value, label]) => ({ value, label }))]} />
        </>}
        {industry !== 'all' && childGroup && (
          <View style={styles.wrapRow}>
            <FilterChip label="すべて" selected={industry === childGroup.name} onPress={() => setIndustry(childGroup.name)} />
            {childGroup.children.map((child) => <FilterChip key={child} label={child} selected={industry === child} onPress={() => setIndustry(child)} />)}
          </View>
        )}
        {listAds.map((ad) => <AdRow key={ad.id} ad={ad} />)}
        {filtered.shown.length ? filtered.shown.map((item) => (
          <RequestCard key={item.id} item={item} favorite={board.favoriteIds.includes(item.id)} onOpen={() => { void board.rememberView(item.id); router.push({ pathname: '/request/[id]', params: { id: item.id } }); }} onFavorite={() => board.toggleFavorite(item.id)} onOffer={() => router.push({ pathname: '/offer', params: { requestId: item.id } })} />
        )) : <EmptyState title="条件に合う投稿がありません" text="絞り込みを変えて探してみましょう。" />}
      </>}
    </Screen>
  );
}

function AdRow({ ad }: { ad: AdSlot }) {
  return (
    <View style={styles.ad}>
      <Text style={styles.adKind}>PR　{ad.memberCompany || ad.memberName}</Text>
      <Pressable onPress={() => { adApi.track({ clicks: [ad.id] }).catch(() => undefined); if (ad.linkUrl) Linking.openURL(ad.linkUrl).catch(() => undefined); }}>
        <Text style={styles.adTitle}>{ad.title}</Text>
        {!!ad.imageUrl && <RemoteImage path={ad.imageUrl} style={styles.adImage} alt="" />}
        {!!ad.description && <Text style={styles.lead}>{adDescriptionPreview(ad.description)}</Text>}
        {!!ad.linkUrl && <Text style={styles.memberMeta}>{ad.linkUrl.replace(/^https?:\/\//, '')}</Text>}
      </Pressable>
      {!ad.mine && <Pressable style={styles.message} onPress={() => router.push({ pathname: '/offer', params: { adId: ad.id } })}><Text style={styles.messageText}>この広告にオファー</Text></Pressable>}
    </View>
  );
}

function Mode({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={[styles.mode, selected && styles.modeOn]} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected }}><Text style={[styles.modeText, selected && styles.modeTextOn]}>{label}</Text></Pressable>;
}

function FilterChip({ label, count, selected, onPress }: { label: string; count?: number; selected: boolean; onPress: () => void }) {
  return <Pressable style={[styles.chip, selected && styles.chipOn]} onPress={onPress}><Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}{count != null ? ` ${count}` : ''}</Text></Pressable>;
}

function ScrollViewRow({ children }: { children: React.ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>{children}</ScrollView>;
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, backgroundColor: '#fff' },
  modeOn: { borderColor: AppColors.blue, backgroundColor: AppColors.blue },
  modeText: { color: '#66758C', fontSize: 15, fontWeight: '800' },
  modeTextOn: { color: '#fff' },
  count: { color: AppColors.ink, fontSize: 18, fontWeight: '800' },
  lead: { color: '#4A5C76', fontSize: 14, lineHeight: 22 },
  input: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 10, backgroundColor: '#fff', color: AppColors.ink, fontSize: 15 },
  row: { gap: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 20, backgroundColor: '#fff' },
  chipOn: { borderColor: AppColors.blue, backgroundColor: AppColors.blue },
  chipText: { color: '#66758C', fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: '#fff' },
  filterToggle: { minHeight: 44, justifyContent: 'center' },
  filterToggleText: { color: AppColors.blue, fontSize: 15, fontWeight: '800' },
  member: { padding: 14, gap: 8, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  memberName: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  memberMeta: { marginTop: 3, color: AppColors.muted, fontSize: 12 },
  message: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#C9D8EE', borderRadius: 10, backgroundColor: '#F4F8FF' },
  messageText: { color: AppColors.blueDark, fontSize: 14, fontWeight: '800' },
  ad: { padding: 14, gap: 8, borderWidth: 1, borderColor: '#E7D7A8', borderRadius: 12, backgroundColor: '#fff' },
  adKind: { color: '#8A6A12', fontSize: 12, fontWeight: '800' },
  adTitle: { color: AppColors.ink, fontSize: 17, fontWeight: '800' },
  adImage: { width: '100%', height: 120, borderRadius: 10, backgroundColor: '#EEF2F8' },
  info: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#5B6B82' },
  infoText: { color: '#fff', fontSize: 12, fontStyle: 'italic', fontWeight: '900' },
  guide: { padding: 14, gap: 8, borderWidth: 1, borderColor: '#E7D7A8', borderRadius: 12, backgroundColor: '#fff' },
  guideHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  guideClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#F0F4F9' },
  guideCloseText: { color: '#41546E', fontSize: 22, fontWeight: '800' },
  hideBtn: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#EEF5FF' },
  hideBtnText: { color: AppColors.blueDark, fontSize: 16, fontWeight: '800' },
});
