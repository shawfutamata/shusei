import { useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { PrimaryButton } from '@/components/chrome';
import { AppColors } from '@/constants/app';
import { requestApi } from '@/lib/api';
import { prepareRequestReport, reportMaxLength, reportReasons, type ReportReason } from '@/lib/conversation-parity';

export function RequestReportSheet({ requestId, title, onClose }: { requestId: string; title: string; onClose: () => void }) {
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
      await requestApi.report(requestId, report.reason, report.details);
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '異議申し立てを送れませんでした。');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <BottomSheet title="この案件への異議申し立て" onClose={() => { if (!inFlight.current) onClose(); }} keyboard>
      {sent ? (
        <View style={styles.form}>
          <Text style={styles.label} accessibilityRole="header" accessibilityLiveRegion="polite">運営へ送信しました</Text>
          <Text style={styles.note}>内容を確認し、必要に応じて対応します。</Text>
          <PrimaryButton label="案件へ戻る" onPress={onClose} />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.note}>対象案件：{title}</Text>
          <Text style={styles.label} accessibilityRole="header">異議申し立ての理由</Text>
          <View accessibilityRole="radiogroup" style={styles.reasons}>
            {reportReasons.map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: value === reason, disabled: sending }}
                disabled={sending}
                onPress={() => setReason(value)}
                style={[styles.option, value === reason && styles.selected]}>
                <Text style={styles.optionText}>{label}</Text>
                {value === reason && <Text style={styles.selectedText}>選択中</Text>}
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>詳しい内容</Text>
          <Text style={styles.note}>{reason === 'other' ? '「その他」の場合は5文字以上で入力してください。' : '任意。「その他」を選んだ場合は入力が必要です。'}</Text>
          <TextInput
            accessibilityLabel="詳しい内容"
            editable={!sending}
            value={details}
            onChangeText={setDetails}
            placeholder="どの部分に問題があるか、わかる範囲で入力してください。"
            placeholderTextColor={AppColors.muted}
            maxLength={reportMaxLength}
            multiline
            textAlignVertical="top"
            style={styles.details}
          />
          <Text style={styles.count}>{details.length}/{reportMaxLength}文字</Text>
          <Text style={styles.note}>運営確認用です。投稿者には申立者の情報を表示しません。</Text>
          {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          <PrimaryButton label={sending ? '送信中…' : '運営へ送る'} disabled={sending || !report} onPress={submit} />
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  label: { color: AppColors.ink, fontWeight: '800', fontSize: 17 },
  reasons: { gap: 6 },
  option: { minHeight: 46, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  selected: { backgroundColor: AppColors.paleBlue, borderColor: AppColors.blue },
  optionText: { color: AppColors.ink, fontSize: 15, flex: 1 },
  selectedText: { color: AppColors.blueDark, fontSize: 13, fontWeight: '800' },
  details: { minHeight: 110, color: AppColors.ink, borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, padding: 12, fontSize: 15, lineHeight: 22 },
  note: { color: AppColors.muted, fontSize: 14, lineHeight: 21 },
  count: { color: AppColors.muted, fontSize: 13, textAlign: 'right' },
  error: { color: '#9B3B2F', fontSize: 14 },
});
