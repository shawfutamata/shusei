import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar as RNStatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTopSafeInset } from '@/lib/screen-insets';
import { topSafeInset } from '@/lib/top-safe-inset';
import { LoginWaveCurtain, LoginWaveHeader, loginIntroState, smooth, useLoginProgress, useReducedLoginMotion } from '@/components/login-wave';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { AppColors } from '@/constants/app';
import { serviceName } from '@/constants/brand';
import { apiBaseUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { completePendingAppAuth, loadLineLoginAvailability, registerFromApp, signInWithProvider, type LineLoginAvailability } from '@/lib/oauth';
import mark from '@/assets/mark.png';
import googleLogo from '@/assets/login/google.png';
import lineLogo from '@/assets/login/line.png';
import emailLogo from '@/assets/login/email.png';

const loginBackground = '#FFFFFF';
const lineGreen = '#06C755';
const loginIcons = { google: googleLogo, line: lineLogo, email: emailLogo };
const providerLabels = { google: 'Googleでログイン', line: 'LINEでログイン', email: 'メールでログイン' };

const lapsedReason: Record<string, string> = {
  invited: 'このアカウントは、まだご利用を開始できない状態です。',
  past_due: '会員契約の確認が取れていません。',
  canceled: '会員契約が終了しています。',
};

export default function SignInScreen() {
  const { user, membership, loading, restoreError, retryRestore, signOut, requestCode, verifyCode, completeSession } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState<'google' | 'line' | 'email' | 'register' | null>(null);
  const [message, setMessage] = useState('');
  const [lineLogin, setLineLogin] = useState<LineLoginAvailability | 'loading'>('loading');
  const [lineRetry, setLineRetry] = useState(0);
  const [covered, setCovered] = useState(false);
  const loginInProgress = useRef(false);
  const sessionReady = useRef(false);
  const sessionCompletion = useRef<Promise<void> | null>(null);
  const finishToken = useCallback(async (token: string) => {
    if (sessionReady.current) return;
    if (!sessionCompletion.current) {
      sessionCompletion.current = completeSession(token).then(() => { sessionReady.current = true; }).finally(() => { sessionCompletion.current = null; });
    }
    await sessionCompletion.current;
  }, [completeSession]);
  const [submittedHere, setSubmittedHere] = useState(false);
  const safeTop = useTopSafeInset();
  const reduced = useReducedLoginMotion();
  const introTime = useLoginProgress(loading ? 0 : 1950, 1950, reduced, 0, true);
  const intro = loginIntroState(introTime);
  const emailReveal = useLoginProgress(emailOpen ? 1 : 0, 1100, reduced);
  const showEmailForm = emailReveal > 0.5;
  const moving = (emailOpen && emailReveal < 1) || (!emailOpen && emailReveal > 0);
  const animationPending = moving || intro.reveal < 1;
  const controlsDisabled = busy !== null || animationPending;
  const onCovered = useCallback(() => setCovered(true), []);
  const showCurtain = !!user && membership?.canUseApp !== false && submittedHere && !covered && reduced === false;

  useEffect(() => {
    let active = true;
    loadLineLoginAvailability().then((status) => { if (active) setLineLogin(status); });
    return () => { active = false; };
  }, [lineRetry]);

  useEffect(() => {
    let active = true;
    async function takeReturn(url: string | null) {
      // LIFFのボタン復帰は、認証ブラウザがまだ開いていても先に届くことがある。
      if (!url || sessionReady.current) return;
      try {
        const result = await completePendingAppAuth(url);
        if (!active || !result || sessionReady.current) return;
        setCovered(false);
        setSubmittedHere(true);
        await finishToken(result.token);
      } catch (error) {
        if (active && !sessionReady.current) setMessage(error instanceof Error ? error.message : '登録を完了できませんでした。');
      }
    }
    Linking.getInitialURL().then((url) => { void takeReturn(url); }).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => { void takeReturn(url); });
    return () => { active = false; subscription.remove(); };
  }, [finishToken]);

  useEffect(() => {
    if (showCurtain) Keyboard.dismiss();
  }, [showCurtain]);

  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={AppColors.blue} /></View>;
  if (restoreError) return <SafeAreaView style={styles.safe}><View style={[styles.page, { justifyContent: 'center' }]}><BrandLockup /><Text style={styles.title}>ログイン状態を確認できません</Text><Text style={styles.lead}>通信環境を確認して、もう一度お試しください。ログイン情報は削除していません。</Text><Pressable style={styles.emailButton} accessibilityRole="button" onPress={retryRestore}><Text style={styles.emailButtonText}>もう一度確認する</Text></Pressable><Pressable style={styles.emailButton} accessibilityRole="button" onPress={() => { void signOut().catch(() => Alert.alert('ログアウトできませんでした', '端末のログイン情報を削除できませんでした。もう一度お試しください。')); }}><Text style={styles.emailButtonText}>ログアウトする</Text></Pressable></View></SafeAreaView>;
  if (user && membership && !membership.canUseApp) return <NoAccessScreen />;
  if (user && !showCurtain) return <Redirect href="/(tabs)" />;

  async function signIn(provider: 'google' | 'line') {
    if (loginInProgress.current || (provider === 'line' && lineLogin !== 'ready')) return;
    loginInProgress.current = true;
    setCovered(false);
    setSubmittedHere(true);
    setBusy(provider);
    setMessage('');
    try {
      const result = await signInWithProvider(provider);
      await finishToken(result.token);
    } catch (error) {
      if (!sessionReady.current) setMessage(error instanceof Error ? error.message : 'ログインできませんでした。');
    } finally {
      loginInProgress.current = false;
      setBusy(null);
    }
  }

  async function submitEmail() {
    if (loginInProgress.current) return;
    loginInProgress.current = true;
    setBusy('email');
    setMessage('');
    try {
      if (step === 'email') {
        await requestCode(email);
        setStep('code');
        setMessage('');
      } else {
        setCovered(false);
        setSubmittedHere(true);
        await verifyCode(email, code);
        sessionReady.current = true;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '処理できませんでした。');
    } finally {
      loginInProgress.current = false;
      setBusy(null);
    }
  }

  async function startRegistration() {
    if (loginInProgress.current) return;
    loginInProgress.current = true;
    setCovered(false);
    setSubmittedHere(true);
    setBusy('register');
    setMessage('');
    try {
      const result = await registerFromApp();
      await finishToken(result.token);
    } catch (error) {
      if (!sessionReady.current) setMessage(error instanceof Error ? error.message : '登録を完了できませんでした。');
    } finally {
      loginInProgress.current = false;
      setBusy(null);
    }
  }

  function openPage(path: string) {
    if (!apiBaseUrl) return;
    WebBrowser.openBrowserAsync(`${apiBaseUrl}${path}`).catch(() => setMessage('ページを開けませんでした。通信環境を確認してください。'));
  }

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled"
          accessibilityElementsHidden={showCurtain} importantForAccessibility={showCurtain ? 'no-hide-descendants' : 'auto'}>
          <LoginWaveHeader progress={emailReveal} introTime={introTime} safeTop={safeTop} onBack={() => { Keyboard.dismiss(); setEmailOpen(false); setMessage(''); }} backDisabled={controlsDisabled || showCurtain} />
          <View style={[styles.loginPage, intro.progress >= 1 && styles.loginPageReady]}>
            {!showEmailForm ? (
              <View style={[styles.loginChoices, { opacity: (1 - smooth(emailReveal / 0.38)) * intro.reveal, transform: [{ translateY: Math.sin(Math.PI * emailReveal) * 26 + (1 - intro.reveal) * 38 }] }]} accessibilityElementsHidden={animationPending} importantForAccessibility={animationPending ? 'no-hide-descendants' : 'auto'}>
                <Text accessibilityRole="header" style={styles.loginPrompt}>ログイン方法を選択</Text>
                <View style={styles.providers}>
                  <ProviderButton provider="google" onPress={() => signIn('google')} busy={busy === 'google'} disabled={controlsDisabled || showCurtain} />
                  <ProviderButton provider="line" onPress={() => signIn('line')} busy={busy === 'line' || lineLogin === 'loading'} disabled={lineLogin !== 'ready' || controlsDisabled || showCurtain} muted={lineLogin !== 'ready'} />
                  <ProviderButton provider="email" onPress={() => { setEmailOpen(true); setMessage(''); }} disabled={controlsDisabled || showCurtain} />
                </View>
                <Pressable onPress={() => { void startRegistration(); }} disabled={controlsDisabled || showCurtain} accessibilityRole="button" accessibilityLabel="初めての方は、新規登録" accessibilityState={{ disabled: controlsDisabled || showCurtain, busy: busy === 'register' }} style={({ pressed }) => [styles.registration, pressed && styles.pressed]}>
                  {busy === 'register' ? <ActivityIndicator color="#2867A6" /> : <Text style={styles.registrationCopy}>初めての方は　<Text style={styles.registrationLink}>新規登録 →</Text></Text>}
                </Pressable>
                {lineLogin === 'loading' && <Text style={styles.help}>LINEログインの準備を確認しています。</Text>}
                {lineLogin === 'unavailable' && <Text style={styles.help}>現在、LINEではログインできません。Googleまたはメールをご利用ください。</Text>}
                {lineLogin === 'error' && (
                  <View style={styles.lineRetry}>
                    <Text style={styles.help}>LINEログインの確認ができませんでした。通信環境を確認して、もう一度お試しください。</Text>
                    <Pressable onPress={() => { setLineLogin('loading'); setLineRetry((value) => value + 1); }} disabled={controlsDisabled || showCurtain} accessibilityRole="button" accessibilityLabel="LINEログインをもう一度確認する" style={styles.lineRetryButton}>
                      <Text style={styles.lineRetryText}>もう一度確認する</Text>
                    </Pressable>
                  </View>
                )}
                {!!message && <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>}
              </View>
            ) : (
              <View style={[styles.emailBox, { opacity: smooth((emailReveal - 0.84) / 0.16) * intro.reveal,
                transform: [{ translateY: 24 * (1 - emailReveal) }] }]} testID="login-email-form" accessibilityElementsHidden={animationPending} importantForAccessibility={animationPending ? 'no-hide-descendants' : 'auto'}>
                <Text style={styles.loginPrompt}>{step === 'email' ? '認証コードをメールで送ります。' : 'メールに届いた6桁の数字を入力'}</Text>
                <View style={styles.emailFields}>
                  <Text style={styles.emailLabel}>{step === 'email' ? 'メールアドレス' : '6桁の認証コード'}</Text>
                  {step === 'email'
                    ? <TextInput accessibilityLabel="メールアドレス" editable={!controlsDisabled && !showCurtain} style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="you@example.com" placeholderTextColor="#8A97AB" returnKeyType="done" onSubmitEditing={submitEmail} />
                    : <TextInput accessibilityLabel="6桁の認証コード" editable={!controlsDisabled && !showCurtain} style={[styles.input, styles.code]} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" placeholder="000000" placeholderTextColor="#8A97AB" maxLength={6} />}
                  {!!message && <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>}
                  <Pressable style={[styles.emailButton, styles.emailSubmit, busy && styles.disabled]} onPress={submitEmail} disabled={controlsDisabled || showCurtain} accessibilityRole="button">
                    {busy === 'email' ? <ActivityIndicator color="#fff" /> : <Text style={styles.emailButtonText}>{step === 'email' ? '認証コードを送る' : 'ログインする'}</Text>}
                  </Pressable>
                  <Pressable onPress={() => { if (step === 'code') { setStep('email'); setCode(''); } else { Keyboard.dismiss(); setEmailOpen(false); } setMessage(''); }} style={styles.textButton} accessibilityRole="button" disabled={controlsDisabled || showCurtain}>
                    <Text style={styles.backLink}>{step === 'code' ? 'メールアドレスを変更' : 'ほかの方法を選ぶ'}</Text>
                  </Pressable>
                </View>
              </View>
            )}

            <View style={[styles.loginFooter, { opacity: intro.reveal * (1 - Math.sin(Math.PI * emailReveal) * 0.65) }]} pointerEvents={intro.reveal < 1 ? 'none' : 'auto'} accessibilityElementsHidden={intro.reveal < 1} importantForAccessibility={intro.reveal < 1 ? 'no-hide-descendants' : 'auto'}>
              <View style={styles.legal}>
                <Pressable onPress={() => openPage('/terms')} style={styles.footerLink} accessibilityRole="link"><Text style={styles.legalLink}>利用規約</Text></Pressable>
                <Pressable onPress={() => openPage('/privacy')} style={styles.footerLink} accessibilityRole="link"><Text style={styles.legalLink}>プライバシーポリシー</Text></Pressable>
                <Pressable onPress={() => openPage('/support')} style={styles.footerLink} accessibilityRole="link"><Text style={styles.legalLink}>サポート</Text></Pressable>
              </View>
              <Pressable onPress={() => openPage('/account/privacy')} style={styles.footerLink} accessibilityRole="link">
                <Text style={styles.legalLink}>LINE連携の解除・退会について</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {showCurtain && <LoginWaveCurtain reduced={reduced} onCovered={onCovered} />}
    </SafeAreaView>
  );
}

function ProviderButton({ provider, onPress, busy = false, disabled, muted = false }: {
  provider: keyof typeof providerLabels; onPress: () => void; busy?: boolean; disabled: boolean; muted?: boolean;
}) {
  const google = provider === 'google';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      accessibilityLabel={providerLabels[provider]} accessibilityState={{ disabled, busy }}
      style={({ pressed }) => [styles.provider, styles[provider], pressed && styles.pressed, muted && styles.disabled]}>
      {busy ? <ActivityIndicator color={google ? AppColors.ink : '#FFFFFF'} /> : <>
        <View style={[styles.iconCell, provider === 'line' && styles.lineDivider]}>
          <Image source={loginIcons[provider]} style={provider === 'line' ? styles.lineLogo : styles.providerLogo} contentFit="contain" accessible={false} alt="" />
        </View>
        <Text style={[styles.providerText, google && styles.googleText]}>{providerLabels[provider]}</Text>
      </>}
    </Pressable>
  );
}

function NoAccessScreen() {
  const { user, membership, signOut, deleteAccount } = useAuth();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  async function handleSignOut() {
    if (busy) return;
    setBusy(true);
    try {
      await signOut();
    } catch (error) {
      Alert.alert('ログアウトできませんでした', error instanceof Error ? error.message : 'もう一度お試しください。');
    } finally {
      setBusy(false);
    }
  }
  function confirmDelete() {
    Alert.alert('アカウント削除を依頼しますか？', 'すぐに消せる場合は削除します。残す必要のある記録がある場合は、依頼を受け付けて運営が確認します。元に戻せません。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '削除を依頼する', style: 'destructive', onPress: () => { setBusy(true); deleteAccount().then((result) => Alert.alert(result.pending ? '削除の依頼を受け付けました' : '削除しました', result.message)).catch((error) => Alert.alert('削除できませんでした', error instanceof Error ? error.message : '通信に失敗しました。')).finally(() => setBusy(false)); } },
    ]);
  }
  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <View style={[styles.flex, { paddingTop: topSafeInset(insets.top, Platform.OS, RNStatusBar.currentHeight) }]}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.page}>
        <BrandLockup />
        <Text style={styles.title}>まだご利用いただけません</Text>
        <Text style={styles.lead}>{lapsedReason[membership?.status ?? ''] ?? 'このアカウントには現在利用権限がありません。'}ご利用の再開は運営窓口までお問い合わせください。</Text>
        <Text style={styles.label}>ログイン中のアカウント</Text>
        <Text style={styles.account}>{user?.email}</Text>
        <Pressable style={[styles.emailButton, busy && styles.disabled]} onPress={() => { void handleSignOut(); }} disabled={busy} accessibilityRole="button">
          <Text style={styles.emailButtonText}>{busy ? 'ログアウト中…' : '別のアカウントでログイン'}</Text>
        </Pressable>
        <Pressable onPress={confirmDelete} disabled={busy} style={styles.textButton} accessibilityRole="button">
          <Text style={styles.destructive}>アカウントを削除する</Text>
        </Pressable>
      </ScrollView>
      </View>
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
  loginScroll: { flexGrow: 1 },
  loginPage: { width: '100%', maxWidth: 480, alignSelf: 'center', flexGrow: 1, paddingHorizontal: 28, paddingTop: 24, paddingBottom: 12, backgroundColor: loginBackground },
  loginPageReady: { zIndex: 3 },
  loginChoices: { gap: 20 },
  loginPrompt: { color: '#52627B', fontSize: 15, lineHeight: 22, fontWeight: '500' },
  providers: { gap: 14 },
  registration: { minHeight: 44, marginTop: -16, justifyContent: 'center', paddingHorizontal: 4 },
  registrationCopy: { color: '#5C6D84', fontSize: 14, lineHeight: 22, fontWeight: '500', textAlign: 'center' },
  registrationLink: { color: '#2867A6', fontWeight: '600' },
  provider: { minHeight: 58, borderRadius: 14, flexDirection: 'row', alignItems: 'center', overflow: 'hidden', paddingVertical: 4 },
  google: { backgroundColor: '#F2F2F2' },
  line: { backgroundColor: lineGreen },
  email: { backgroundColor: '#155CB5' },
  pressed: { opacity: 0.82 },
  iconCell: { width: 56, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  lineDivider: { borderRightWidth: 1, borderRightColor: 'rgba(0,0,0,0.08)' },
  providerLogo: { width: 23, height: 23 },
  lineLogo: { width: 34, height: 34 },
  providerText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', flex: 1, textAlign: 'center', paddingHorizontal: 14, paddingRight: 42 },
  googleText: { color: '#1F1F1F', fontWeight: '500' },
  disabled: { opacity: 0.55 },
  message: { color: AppColors.blueDark, fontSize: 15, lineHeight: 24, fontWeight: '700' },
  textButton: { minHeight: 44, justifyContent: 'center' },
  backLink: { color: '#2867A6', fontSize: 14, lineHeight: 22, fontWeight: '500', textAlign: 'center' },
  emailBox: {},
  emailFields: { gap: 14, marginTop: 33 },
  emailLabel: { color: '#30425F', fontSize: 15, lineHeight: 22, fontWeight: '600' },
  emailSubmit: { marginTop: 8 },
  label: { color: '#30425F', fontSize: 16, fontWeight: '800' },
  account: { color: AppColors.ink, fontSize: 17, fontWeight: '700' },
  input: { minHeight: 58, paddingHorizontal: 18, borderWidth: 0, borderRadius: 14, backgroundColor: '#F2F5F9', color: AppColors.ink, fontSize: 17, fontWeight: '400' },
  code: { textAlign: 'center', fontSize: 25, letterSpacing: 8, fontWeight: '400' },
  emailButton: { minHeight: 58, borderRadius: 14, backgroundColor: '#155CB5', alignItems: 'center', justifyContent: 'center' },
  emailButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  help: { color: '#5C6D84', fontSize: 14, lineHeight: 23, fontWeight: '600' },
  lineRetry: { gap: 10 },
  lineRetryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#155CB5' },
  lineRetryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  destructive: { color: '#C0392B', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  loginFooter: { marginTop: 'auto', paddingTop: 12, alignItems: 'center' },
  legal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 15, justifyContent: 'center' },
  footerLink: { minHeight: 44, justifyContent: 'center' },
  legalLink: { color: '#7B8799', fontSize: 12, lineHeight: 16, fontWeight: '500', textAlign: 'center' },
});
