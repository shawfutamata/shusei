import { membershipFeatures } from '@/lib/membership-plan';
import * as Clipboard from 'expo-clipboard';
import { useVideoPlayer, VideoView } from 'expo-video';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, BackBar, PrimaryButton, Screen } from '@/components/chrome';
import { DetailPhoto } from '@/components/detail-photo';
import { ImageViewer } from '@/components/image-viewer';
import { RequestFallbackCover } from '@/components/request-fallback-cover';
import { RequestReportSheet } from '@/components/request-report-sheet';
import { AppColors } from '@/constants/app';
import { serviceUrl } from '@/constants/brand';
import { apiImageSource, requestApi, type ApiImageSource } from '@/lib/api';
import { useAdSheet } from '@/lib/ad-sheet';
import { useBoard } from '@/lib/board-store';
import { mobileAdIntakeAllowed } from '@/lib/mobile-ad-intake';
import { budgetText, isOpenRequest, workIntentFor, workIntentOptions } from '@/lib/board-view';
import { isSafeHttpUrl, splitHttpUrls } from '@/lib/http-url-text';
import { isUnlimitedListingDeadline, listingDeadlineLabel } from '@/lib/listing-deadline';

export default function RequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const board = useBoard();
  const { openAdSheet } = useAdSheet();
  const item = board.requests.find((request) => request.id === id);
  const refreshIfStale = board.refreshIfStale;
  useFocusEffect(useCallback(() => { void refreshIfStale(); }, [refreshIfStale]));
  const [reporting, setReporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [photo, setPhoto] = useState('');
  if (!item) return <Screen><BackBar title="案件" iconOnly /><Text style={styles.miss}>{board.loading || board.refreshing ? '読み込んでいます…' : board.error || 'この案件は見つかりませんでした。'}</Text>{!board.refreshing && <PrimaryButton label="もう一度読み込む" onPress={() => void board.refresh()} />}</Screen>;
  const current = item;
  const favorite = board.favoriteIds.includes(current.id);
  const intent = workIntentOptions[workIntentFor(current.workIntent)];
  const canExtend = membershipFeatures({level:board.stats?.level??1,paid:board.stats?.paid??false}).canExtend && isOpenRequest(current) && !current.extendedAt && !isUnlimitedListingDeadline(current.deadline);
  function extend() {
    requestApi.extend(current.id).then(() => { Alert.alert('延長しました', '期限を2週間延ばしました。'); void board.refresh(); }).catch((error) => Alert.alert('延長できませんでした', error instanceof Error ? error.message : ''));
  }
  function confirmRemove() {
    Alert.alert('この案件を削除しますか', '届いたオファーとやり取りも一緒に消えます。', [
      { text: 'やめる', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { requestApi.remove(current.id).then(() => { void board.refresh(); router.back(); }).catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '')); } },
    ]);
  }
  return (
    <Screen>
      <BackBar title="案件の詳細" iconOnly right={
        <Pressable onPress={() => board.toggleFavorite(current.id)} accessibilityRole="button" accessibilityLabel={favorite ? 'お気に入りから外す' : 'お気に入りに保存'}>
          <Text style={styles.heart}>{favorite ? '♥ 保存済み' : '♡ お気に入り'}</Text>
        </Pressable>
      } />
      <Text style={styles.meta}>{current.authorName}さんの案件です。</Text>
      <View style={styles.row}>
        <Text style={styles.kind}>{intent.label}</Text>
        {current.sample && <Text style={styles.kind}>サンプル</Text>}
      </View>
      <Text style={styles.title} accessibilityRole="header">{current.title}</Text>
      {!current.sample && isOpenRequest(current) && <Pressable onPress={() => { Clipboard.setStringAsync(`${serviceUrl}/?request=${encodeURIComponent(current.id)}`).then(() => setCopied(true)); }}><Text style={styles.link}>{copied ? 'コピーしました' : '案件URLをコピー'}</Text></Pressable>}
      {!!current.description && <LinkifiedBody text={current.description} />}
      {current.imageUrls.length
        ? <View style={styles.images}>{current.imageUrls.map((path, index) => (
          <Pressable key={path} onPress={() => setPhoto(path)} accessibilityRole="imagebutton" accessibilityLabel={`${current.title}の写真 ${index + 1}枚目を拡大`}>
            <DetailPhoto path={path} />
            <Text style={styles.photoHint}>タップで拡大</Text>
          </Pressable>
        ))}</View>
        : <RequestFallbackCover industryTags={current.industryTags} size="detail" />}
      {!!photo && <ImageViewer path={photo} onClose={() => setPhoto('')} />}
      {!!current.videoUrl && <RequestVideo path={current.videoUrl} />}
      <View style={styles.facts}>
        <Fact label="予算" value={budgetText(item)} />
        <Fact label="希望エリア" value={current.area || '指定なし'} />
        <Fact label="募集期限" value={listingDeadlineLabel(current.deadline)} />
        <Fact label="状態" value={isOpenRequest(item) ? '募集中' : '募集終了'} />
      </View>
      <View style={styles.tags}>{current.industryTags.map((tag) => <Text key={tag} style={styles.tag}>{tag}</Text>)}{(current.keywords ?? []).map((keyword) => <Text key={`kw-${keyword}`} style={styles.tag}>{keyword}</Text>)}</View>
      <View style={styles.person}>
        <Avatar path={current.authorAvatarUrl} name={current.authorName} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{current.authorName}</Text>
          <Text style={styles.meta}>{[current.authorPositionTitle, current.authorCompany].filter(Boolean).join('｜')}</Text>
          {!!current.authorBusinessArea && <Text style={styles.meta}>{current.authorBusinessArea}</Text>}
        </View>
      </View>
      {!!current.authorFacebookUrl && <Pressable onPress={() => Linking.openURL(current.authorFacebookUrl)}><Text style={styles.link}>Facebookを開く</Text></Pressable>}
      <Text style={styles.meta}>オファー {current.offerCount}件　リファラル {current.referralCount}件</Text>
      {current.sample ? <Text style={styles.meta}>これは掲示板の見本です。実在の会員の投稿ではないので、オファーは送れません。</Text> : !current.mine && <PrimaryButton label="この人にオファーする" onPress={() => router.push({ pathname: '/offer', params: { requestId: current.id } })} />}
      {current.mine && <>
        <Text style={styles.name}>あなたの案件</Text>
        <PrimaryButton label="編集する" onPress={() => router.push({ pathname: '/edit-request', params: { id: current.id } })} />
        {canExtend && <PrimaryButton label="期限を14日のばす" onPress={extend} />}
        {current.extendedAt ? <Text style={styles.meta}>延長ずみ</Text> : null}
        {mobileAdIntakeAllowed(board.stats) && <PrimaryButton label="広告で上位に出す" onPress={() => { openAdSheet(); router.back(); }} />}
        <Pressable onPress={confirmRemove}><Text style={styles.danger}>削除する</Text></Pressable>
      </>}
      {(current.myIntroCount > 0 || (current.mine && current.introCount > 0)) && (
        <View style={styles.notice}>
          <Text style={styles.name}>{current.mine ? `オファーが${current.introCount}件届いています` : `あなたはこの案件にオファーを${current.myIntroCount}件送りました`}</Text>
          <Text style={styles.meta}>{current.mine ? 'オファーの中身は「オファー」で読めます' : '中身は投稿者だけが読めます。ここには出ません'}</Text>
          {current.mine && <Pressable onPress={() => router.push('/offers')}><Text style={styles.link}>届いたオファーを見る</Text></Pressable>}
        </View>
      )}
      {!current.mine && !current.sample && <Pressable style={styles.reportLink} accessibilityRole="button" onPress={() => setReporting(true)}><Text style={styles.link}>この案件に異議申し立て</Text></Pressable>}
      {reporting && !current.mine && !current.sample && <RequestReportSheet key={current.id} requestId={current.id} title={current.title} onClose={() => setReporting(false)} />}
    </Screen>
  );
}

function RequestVideo({ path }: { path: string }) {
  const [source, setSource] = useState<ApiImageSource | null>(null);
  useEffect(() => { apiImageSource(path).then(setSource).catch(() => setSource(null)); }, [path]);
  const player = useVideoPlayer(source ?? null, (next) => { next.pause(); });
  if (!source) return null;
  return <VideoView player={player} style={styles.video} nativeControls contentFit="contain" />;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <Text style={styles.fact}><Text style={styles.factLabel}>{label}　</Text>{value}</Text>;
}

function LinkifiedBody({ text }: { text: string }) {
  return (
    <Text style={styles.body}>
      {splitHttpUrls(text).map((part, index) => part.kind === 'url'
        ? <Text
            key={`${part.value}-${index}`}
            style={styles.bodyLink}
            accessibilityRole="link"
            onPress={() => {
              if (!isSafeHttpUrl(part.value)) return;
              void Linking.openURL(part.value).catch(() => Alert.alert('リンクを開けませんでした'));
            }}
          >{part.value}</Text>
        : part.value)}
    </Text>
  );
}

const styles = StyleSheet.create({
  miss: { color: AppColors.muted, fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kind: { paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden', borderRadius: 6, backgroundColor: '#EAF1FF', color: AppColors.blueDark, fontWeight: '800' },
  heart: { color: '#EF4F72', fontWeight: '800' },
  title: { color: AppColors.ink, fontSize: 24, lineHeight: 32, fontWeight: '800' },
  body: { color: '#40506A', fontSize: 15, lineHeight: 24 },
  bodyLink: { color: AppColors.blue, textDecorationLine: 'underline', fontWeight: '800' },
  images: { gap: 10 },
  photoHint: { marginTop: 6, color: AppColors.blueDark, fontSize: 13, fontWeight: '800' },
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: '#111' },
  notice: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F4F8FF' },
  facts: { padding: 12, gap: 6, borderRadius: 12, backgroundColor: '#fff' },
  fact: { color: AppColors.ink, fontSize: 14, fontWeight: '700' },
  factLabel: { color: '#8190A5', fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: '#EEF5FF', color: '#315FA4', fontSize: 12, fontWeight: '700' },
  person: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  name: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  meta: { marginTop: 3, color: AppColors.muted, fontSize: 12 },
  link: { color: AppColors.blue, fontSize: 14, fontWeight: '800' },
  danger: { color: '#9B3B2F', fontSize: 14, fontWeight: '800' },
  reportLink: { minHeight: 44, justifyContent: 'center' },
});
