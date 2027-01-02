import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { BackBar, PrimaryButton, Screen, TextField } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { introductionApi } from '@/lib/api';
import { useBoard } from '@/lib/board-store';
import { membershipFeatures } from '@/lib/membership-plan';

export default function OfferScreen() {
  const { requestId, adId } = useLocalSearchParams<{ requestId?: string; adId?: string }>();
  const board = useBoard();
  const request = board.requests.find((item) => item.id === requestId);
  const ad = board.ads.find((item) => item.id === adId);
  const title = request?.title || ad?.title || 'オファー';
  const [kind, setKind] = useState<'referral' | 'self'>('referral');
  const [personName, setPersonName] = useState('');
  const [personCompany, setPersonCompany] = useState('');
  const [relationship, setRelationship] = useState('');
  const [fitReason, setFitReason] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const selfAllowed=membershipFeatures({level:board.stats?.level??1,paid:board.stats?.paid??false}).canSelfOffer;

  async function send() {
    if (kind === 'self' && !selfAllowed) return;
    if (!personName.trim() || !personCompany.trim() || !fitReason.trim() || (kind === 'referral' && (!relationship.trim() || !consent))) {
      return Alert.alert('入力を確認してください', kind === 'referral' ? 'お名前、会社、関係、理由、ご本人の了承を確認してください。' : 'ご担当者名、会社、お請けできることを入力してください。');
    }
    setBusy(true);
    try {
      await introductionApi.send({
        requestId: requestId || undefined,
        adId: adId || undefined,
        kind,
        personName: personName.trim(),
        personCompany: personCompany.trim(),
        relationship: kind === 'self' ? '自社で請け負います' : relationship.trim(),
        fitReason: fitReason.trim(),
        consentConfirmed: kind === 'self' || consent,
      });
      Alert.alert('オファーを送りました', '相手とのやり取りはメッセージにまとまります。', [{ text: 'メッセージを見る', onPress: () => router.replace('/(tabs)/messages') }]);
      void board.refresh();
    } catch (error) {
      Alert.alert('送れませんでした', error instanceof Error ? error.message : '通信を確認してください。');
    } finally { setBusy(false); }
  }

  return (
    <Screen>
      <BackBar title={adId ? 'この広告にオファー' : 'この案件にオファー'} />
      <Text style={styles.lead}>「{title}」へのオファーです。</Text>
      <Pressable style={[styles.kind, kind === 'referral' && styles.kindOn]} onPress={() => setKind('referral')}>
        <Text style={styles.kindTitle}>知り合いを紹介する</Text>
        <Text style={styles.kindText}>人をつなぐ紹介です。どの会員でも送れます。</Text>
      </Pressable>
      <Pressable style={[styles.kind, kind === 'self' && styles.kindOn]} onPress={() => { setKind('self'); if (!personName && board.stats) { setPersonName(board.stats.displayName); setPersonCompany(board.stats.company); } }}>
        <Text style={styles.kindTitle}>自社で請け負う</Text>
        <Text style={styles.kindText}>仕事を受ける話です。有料会員向けの機能です。</Text>
      </Pressable>
      {kind === 'self' && !selfAllowed ? <Text style={styles.locked}>自社で請け負うオファーは、有料会員向けの機能です。知り合いの紹介はこのまま送れます。</Text> : <>
        <TextField label={kind === 'self' ? 'ご担当者名' : 'お名前'} value={personName} onChangeText={setPersonName} />
        <TextField label="会社・屋号" value={personCompany} onChangeText={setPersonCompany} />
        {kind === 'referral' && <TextField label="あなたとの関係" value={relationship} onChangeText={setRelationship} placeholder="例：取引先、友人" />}
        <TextField label={kind === 'self' ? 'お請けできること・実績' : 'オファーしたい理由'} value={fitReason} onChangeText={setFitReason} multiline />
        {kind === 'referral' && <Pressable style={styles.consent} onPress={() => setConsent((value) => !value)}><Text style={styles.consentText}>{consent ? '☑' : '☐'} ご本人にオファーの了承を得ています</Text></Pressable>}
        <PrimaryButton label={busy ? '送っています…' : 'オファーを送る'} onPress={send} disabled={busy} />
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { color: '#30425F', fontSize: 15, lineHeight: 22 },
  kind: { padding: 12, borderWidth: 1, borderColor: AppColors.line, borderRadius: 12, backgroundColor: '#fff' },
  kindOn: { borderColor: AppColors.blue, backgroundColor: '#F4F8FF' },
  kindTitle: { color: AppColors.ink, fontSize: 16, fontWeight: '800' },
  kindText: { marginTop: 4, color: AppColors.muted, fontSize: 13, lineHeight: 19 },
  locked: { color: '#30425F', fontSize: 14, lineHeight: 22 },
  consent: { minHeight: 48, justifyContent: 'center' },
  consentText: { color: AppColors.ink, fontSize: 14, lineHeight: 22 },
});
