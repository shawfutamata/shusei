import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AdOfferSheet } from '@/components/ad-sheet';
import { Screen } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { useBoard } from '@/lib/board-store';
import { campaignUntilLabel } from '@/lib/board-view';

export default function AdsScreen() {
  const board = useBoard();
  const params = useLocalSearchParams<{ apply?: string }>();
  const [open, setOpen] = useState(true);
  const [seenApply, setSeenApply] = useState(params.apply ?? '');
  if ((params.apply ?? '') !== seenApply) {
    setSeenApply(params.apply ?? '');
    if (params.apply) setOpen(true);
  }
  const campaign = board.stats?.campaignPlan !== false;
  const until = campaignUntilLabel(board.stats?.campaignUntil || '2027-02-28');
  return (
    <Screen header>
      <Text style={{ color: '#1C2B45', fontSize: 22, fontWeight: '900' }}>広告掲載{campaign ? '（無料）' : ''}</Text>
      <Text style={{ color: '#52637A', fontSize: 14, lineHeight: 22 }}>{campaign ? `${until}まで、掲載料は0円です。カード登録もお支払いも要りません。` : '掲載の申し込みは、無料の期間にアプリから行えます。'}</Text>
      <Pressable onPress={() => setOpen(true)} style={{ minHeight: 72, padding: 16, borderRadius: 15, backgroundColor: AppColors.accent, justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900' }}>{campaign ? '無料で広告を申し込む' : '広告を出す'}</Text>
        <Text style={{ marginTop: 4, color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '800' }}>4ステップで完了・掲載料0円</Text>
      </Pressable>
      <AdOfferSheet visible={open} onClose={() => setOpen(false)} campaign={campaign} campaignUntil={board.stats?.campaignUntil || '2027-02-28'} by={board.stats?.company || board.stats?.displayName || ''} onChanged={() => { void board.refresh(); }} />
    </Screen>
  );
}
