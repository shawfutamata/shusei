import { useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { PrimaryButton } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { safetyApi } from '@/lib/api';
import { prepareRequestReport, reportMaxLength, reportReasons, type ReportReason } from '@/lib/conversation-parity';

export function MemberReportSheet({ targetKind, targetId, title, onClose }: {
  targetKind: 'member' | 'message'; targetId: string; title: string; onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const report = prepareRequestReport(reason, details);

  async function submit() {
    if (!report || inFlight.current || sent) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    Keyboard.dismiss();
    try {
      await safetyApi.report(targetKind, targetId, report.reason, report.details);
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '異議申し立てを送れませんでした。');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <BottomSheet title={targetKind === 'message' ? 'このメッセージへの異議申し立て' : 'この会員への異議申し立て'} onClose={() => { if (!inFlight.current) onClose(); }} keyboard>
      {sent ? (
        <View style={styles.form}>
          <Text style={styles.label} accessibilityRole="header">運営へ送信しました</Text>
          <Text style={styles.note}>内容を確認し、必要に応じて対応します。</Text>
          <PrimaryButton label="閉じる" onPress={onClose} />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.note}>対象：{title}</Text>
          <Text style={styles.label}>異議申し立ての理由</Text>
          {reportReasons.map(([value, label]) => (
            <Pressable key={value} onPress={() => setReason(value)} style={[styles.option, value === reason && styles.selected]}>
              <Text style={styles.optionText}>{label}</Text>
            </Pressable>
          ))}
          <TextInput value={details} onChangeText={setDetails} placeholder="詳しい内容" placeholderTextColor={AppColors.muted} maxLength={reportMaxLength} multiline style={styles.details} />
          {!!error && <Text style={styles.error}>{error}</Text>}
          <PrimaryButton label={sending ? '送信中…' : '運営へ送る'} disabled={sending || !report} onPress={submit} />
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  label: { color: AppColors.ink, fontWeight: '800', fontSize: 17 },
  option: { minHeight: 46, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  selected: { backgroundColor: AppColors.paleBlue, borderColor: AppColors.blue },
  optionText: { color: AppColors.ink, fontSize: 15 },
  details: { minHeight: 90, color: AppColors.ink, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, padding: 12, fontSize: 15 },
  note: { color: AppColors.muted, fontSize: 14, lineHeight: 21 },
  error: { color: '#9B3B2F', fontSize: 14 },
});
