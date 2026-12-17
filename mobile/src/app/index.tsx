import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { Image } from 'expo-image';
import { AppColors } from '@/constants/app';
import { serviceName } from '@/constants/brand';
import { apiBaseUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { lineLoginEnabled, signInWithProvider } from '@/lib/oauth';
import mark from '@/assets/mark.png';

const loginBackground = '#FFFFFF';
const lineGreen = '#06C755';
const lineGreenPressed = '#05B34C';
const googleBorder = '#DADCE0';

const lapsedReason: Record<string, string> = {
  invited: 'このアカウントは、まだご利用を開始できない状態です。',
  past_due: '会員契約の確認が取れていません。',
  canceled: '会員契約が終了しています。',
};

export default function SignInScreen() {
  const { user, membership, loading, requestCode, verifyCode, completeSession } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState<'google' | 'line' | 'email' | null>(null);
  const [message, setMessage] = useState('');
  const [lineLogin, setLineLogin] = useState(false);

  useEffect(() => { lineLoginEnabled().then(setLineLogin).catch(() => setLineLogin(false)); }, []);

  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={AppColors.blue} /></View>;
  if (user && membership && !membership.canUseApp) return <NoAccessScreen />;
  if (user) return <Redirect href="/(tabs)" />;

  async function signIn(provider: 'google' | 'line') {
    setBusy(provider);
    setMessage('');
    try {
      const result = await signInWithProvider(provider);
      await completeSession(result.token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ログインできませんでした。');
    } finally {
      setBusy(null);
    }
  }

  async function submitEmail() {
    setBusy('email');
    setMessage('');
    try {
      if (step === 'email') {
        await requestCode(email);
        setStep('code');
        setMessage('メールに届いた6桁の数字を入力してください。');
      } else {
        await verifyCode(email, code);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '処理できませんでした。');
    } finally {
      setBusy(null);
    }
  }

  function openPage(path: string) {
    if (!apiBaseUrl) return;
    WebBrowser.openBrowserAsync(`${apiBaseUrl}${path}`).catch(() => setMessage('ページを開けませんでした。通信環境を確認してください。'));
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <BrandLockup />
          <Text style={styles.title}>会員ログイン</Text>
          <Text style={styles.lead}>{lineLogin
            ? '登録したときのGoogleアカウント、または連携済みのLINEでログインしてください。'
            : '登録したメールアドレスと同じGoogleアカウントでログインしてください。'}</Text>

          <Pressable style={({ pressed }) => [styles.googleButton, pressed && styles.googleButtonPressed, busy && styles.disabled]} onPress={() => signIn('google')} disabled={busy !== null} accessibilityRole="button" accessibilityLabel="Googleでログイン">
            {busy === 'google' ? <ActivityIndicator color={AppColors.ink} /> : <><View style={styles.googleMark}><Text style={styles.googleMarkText}>G</Text></View><Text style={styles.googleText}>Googleでログイン</Text></>}
          </Pressable>
          {lineLogin && (
            <Pressable style={({ pressed }) => [styles.lineButton, pressed && styles.lineButtonPressed, busy && styles.disabled]} onPress={() => signIn('line')} disabled={busy !== null} accessibilityRole="button" accessibilityLabel="LINEでログイン">
              {busy === 'line' ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.lineText}>LINEでログイン</Text>}
            </Pressable>
          )}
          {!!message && <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>}

          {emailOpen ? (
            <View style={styles.emailBox}>
              <Text style={styles.label}>{step === 'email' ? 'メールアドレス' : '6桁の認証コード'}</Text>
              {step === 'email'
                ? <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="you@example.com" placeholderTextColor="#8A97AB" />
                : <TextInput style={[styles.input, styles.code]} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" placeholder="000000" placeholderTextColor="#8A97AB" maxLength={6} />}
              <Pressable style={[styles.emailButton, busy && styles.disabled]} onPress={submitEmail} disabled={busy !== null} accessibilityRole="button">
                {busy === 'email' ? <ActivityIndicator color="#fff" /> : <Text style={styles.emailButtonText}>{step === 'email' ? '認証コードを送る' : 'ログインする'}</Text>}
              </Pressable>
              <Pressable onPress={() => { if (step === 'code') { setStep('email'); setCode(''); setMessage(''); } else { setEmailOpen(false); setMessage(''); } }} style={styles.textButton} accessibilityRole="button">
                <Text style={styles.link}>{step === 'code' ? 'メールアドレスを変更' : '戻る'}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => { setEmailOpen(true); setMessage(''); }} style={styles.textButton} accessibilityRole="button">
              <Text style={styles.quietLink}>メールアドレスでログイン</Text>
            </Pressable>
          )}

          <View style={styles.register}>
            <Text style={styles.registerTitle}>初めてTASUKIを使う方へ</Text>
            <Text style={styles.registerLead}>こちらは、登録がお済みの方のログイン画面です。</Text>
            <Pressable onPress={() => openPage('/register')} accessibilityRole="link" style={styles.textButton}>
              <Text style={styles.link}>無料アカウントを作成</Text>
            </Pressable>
            <Text style={styles.registerNote}>{lineLogin ? 'GoogleまたはLINEで登録できます。' : 'Googleアカウントで登録できます。'}{'\n'}本人確認が終わると、すぐに使えます。</Text>
          </View>

          <Text style={styles.help}>{lineLogin
            ? 'ログインできないときは、登録したGoogleアカウントか、連携したLINEかをご確認ください。解決しない場合は運営窓口へお問い合わせください。'
            : 'ログインできないときは、登録したメールアドレスのGoogleアカウントかをご確認ください。解決しない場合は運営窓口へお問い合わせください。'}</Text>
          <Pressable onPress={() => openPage('/account/privacy')} style={styles.textButton} accessibilityRole="link">
            <Text style={styles.quietLink}>LINE連携の解除・退会について</Text>
          </Pressable>
          <View style={styles.legal}>
            <Pressable onPress={() => openPage('/terms')} accessibilityRole="link"><Text style={styles.legalLink}>利用規約</Text></Pressable>
            <Pressable onPress={() => openPage('/privacy')} accessibilityRole="link"><Text style={styles.legalLink}>プライバシーポリシー</Text></Pressable>
            <Pressable onPress={() => openPage('/support')} accessibilityRole="link"><Text style={styles.legalLink}>サポート</Text></Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function NoAccessScreen() {
  const { user, membership, signOut, deleteAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  function confirmDelete() {
    Alert.alert('アカウントを削除', 'プロフィール、投稿、紹介、登録した画像、通知設定をすべて削除します。元に戻せません。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除する', style: 'destructive', onPress: () => { setBusy(true); deleteAccount().catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '通信に失敗しました。')).finally(() => setBusy(false)); } },
    ]);
  }
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.page}>
        <BrandLockup />
        <Text style={styles.title}>まだご利用いただけません</Text>
        <Text style={styles.lead}>{lapsedReason[membership?.status ?? ''] ?? 'このアカウントには現在利用権限がありません。'}ご利用の再開は運営窓口までお問い合わせください。</Text>
        <Text style={styles.label}>ログイン中のアカウント</Text>
        <Text style={styles.account}>{user?.email}</Text>
        <Pressable style={[styles.emailButton, busy && styles.disabled]} onPress={signOut} disabled={busy} accessibilityRole="button">
          <Text style={styles.emailButtonText}>別のアカウントでログイン</Text>
        </Pressable>
        <Pressable onPress={confirmDelete} disabled={busy} style={styles.textButton} accessibilityRole="button">
          <Text style={styles.destructive}>アカウントを削除する</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function BrandLockup() {
  return (
    <View style={styles.brand}>
      <Image source={mark} style={styles.mark} contentFit="contain" alt="" />
      <Text style={styles.brandName}>{serviceName}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: loginBackground },
  flex: { flex: 1, backgroundColor: loginBackground },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: loginBackground },
  page: { flexGrow: 1, backgroundColor: loginBackground, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 36, gap: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  mark: { width: 40, height: 40, flexShrink: 0 },
  brandName: { color: AppColors.ink, fontSize: 22, lineHeight: 40, fontWeight: '900', letterSpacing: 0.8 },
  title: { color: AppColors.ink, fontSize: 32, lineHeight: 42, fontWeight: '900' },
  lead: { color: '#30425F', fontSize: 17, lineHeight: 28, fontWeight: '600' },
  googleButton: { minHeight: 58, marginTop: 8, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: googleBorder, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  googleButtonPressed: { backgroundColor: '#F6F8FA' },
  googleMark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  googleMarkText: { color: '#4285F4', fontSize: 16, fontWeight: '900' },
  googleText: { color: '#17233C', fontSize: 18, fontWeight: '800' },
  lineButton: { minHeight: 58, borderRadius: 12, backgroundColor: lineGreen, alignItems: 'center', justifyContent: 'center' },
  lineButtonPressed: { backgroundColor: lineGreenPressed },
  lineText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  message: { color: AppColors.blueDark, fontSize: 15, lineHeight: 24, fontWeight: '700' },
  register: { marginTop: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#D3E3F2', gap: 6 },
  registerTitle: { color: AppColors.ink, fontSize: 18, fontWeight: '900' },
  registerLead: { color: '#30425F', fontSize: 16, lineHeight: 26, fontWeight: '600' },
  registerNote: { color: '#30425F', fontSize: 15, lineHeight: 24, fontWeight: '600' },
  textButton: { minHeight: 44, justifyContent: 'center' },
  link: { color: AppColors.blue, fontSize: 17, fontWeight: '800', textDecorationLine: 'underline' },
  quietLink: { color: AppColors.blue, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emailBox: { gap: 10, paddingTop: 4 },
  label: { color: '#30425F', fontSize: 16, fontWeight: '800' },
  account: { color: AppColors.ink, fontSize: 17, fontWeight: '700' },
  input: { minHeight: 56, paddingHorizontal: 14, borderWidth: 1, borderColor: '#CBD7E7', borderRadius: 12, backgroundColor: '#fff', color: AppColors.ink, fontSize: 18, fontWeight: '600' },
  code: { textAlign: 'center', fontSize: 24, letterSpacing: 8, fontWeight: '800' },
  emailButton: { minHeight: 56, borderRadius: 12, backgroundColor: AppColors.blue, alignItems: 'center', justifyContent: 'center' },
  emailButtonText: { color: '#fff', fontSize: 17, fontWeight: '800' },
  help: { color: '#5C6D84', fontSize: 14, lineHeight: 23, fontWeight: '600' },
  destructive: { color: '#C0392B', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' },
  legalLink: { color: '#5C6D84', fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
});
