import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import googleLogo from '@/assets/login/google.png';
import lineLogo from '@/assets/login/line.png';
import emailLogo from '@/assets/login/email.png';
import { AppColors } from '@/constants/app';
import { registrationApi, type LineRegistrationDraft } from '@/lib/api';
import { prefillWithLine, registerWithGoogle, registerWithLine } from '@/lib/oauth';

// Web版と同じ説明と任意の通知選択を維持する。tests/mobile-registration-runtime.mjs で文言の一致も検証。
const lineDisclosure = 'LINEのユーザーIDと暗号化した認証トークンを、ログイン・連携管理と希望したLINE通知のために取得し、連携中は24時間を超えて保存・利用することに同意します。お名前・メールアドレスはLINEから取得せず、この画面でご本人が入力した情報を使用します。LINE通知とメールのお知らせは別々に選べます。';

type Props = {
  invite?: string;
  onClose: () => void;
  onSession: (token: string) => Promise<void>;
  onLegal: (path: '/terms' | '/privacy') => void;
};
type Options = { google: boolean; line: boolean; email: boolean; linePrefill: boolean };
type Busy = 'google' | 'send' | 'line' | 'line-prefill' | 'email-send' | 'email-verify';
const prefillDisclosure = 'LINEの表示名を一時的に読み込み、登録する名前の候補として表示することに同意する（任意）';
const confirmedLineDisclosure = lineDisclosure.replace('お名前・メールアドレスはLINEから取得せず、この画面でご本人が入力した情報を使用します。', '表示名は候補としてのみ使い、ここでご本人が確認した名前を登録します。メールアドレスはLINEから取得せず、入力・認証したものを使用します。');

export function NativeRegistration({ invite, onClose, onSession, onLegal }: Props) {
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsError, setOptionsError] = useState(false);
  const [loadSequence, setLoadSequence] = useState(0);
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [lineConsent, setLineConsent] = useState(false);
  const [mailConsent, setMailConsent] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);
  const [lineFormOpen, setLineFormOpen] = useState(false);
  const [profileConsent, setProfileConsent] = useState(false);
  const [linePrefill, setLinePrefill] = useState('');
  const [prefillStatus, setPrefillStatus] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailDraftId, setEmailDraftId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState<LineRegistrationDraft>();
  const [verified, setVerified] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const active = useRef(true);
  const retrySeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const allowed = consent && adult;
  const profileAllowed = allowed && Boolean(name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const lineAllowed = profileAllowed && lineConsent;
  const hasDraft = Boolean(draft || emailDraftId);

  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    let live = true;
    registrationApi.options().then(
      (value) => { if (live) setOptions({ google: value.google === true, line: value.line === true, email: value.email === true, linePrefill: value.linePrefill === true }); },
      () => { if (live) setOptionsError(true); },
    );
    return () => { live = false; };
  }, [loadSequence]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pending.current) { Keyboard.dismiss(); onClose(); }
      return true;
    });
    return () => listener.remove();
  }, [onClose]);
  useEffect(() => {
    if (!resendAt) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= resendAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  async function run(action: Busy) {
    if (pending.current || !allowed) return;
    if (action === 'google' && (!options?.google || lineOpen || emailOpen)) return;
    if (action === 'email-send' && (!options?.email || !emailOpen || !profileAllowed || retrySeconds > 0)) return;
    if (action === 'email-verify' && (!options?.email || !emailOpen || !emailDraftId || !/^\d{6}$/.test(code))) return;
    if (action === 'line-prefill' && (!options?.linePrefill || !profileConsent || draft || lineFormOpen)) return;
    if (action === 'send' && (!options?.line || !lineAllowed || retrySeconds > 0)) return;
    if (action === 'line' && (!options?.line || !draft || (!verified && !/^\d{6}$/.test(code)))) return;
    pending.current = true;
    setBusy(action);
    setMessage('');
    Keyboard.dismiss();
    try {
      if (action === 'line-prefill') {
        const result = await prefillWithLine(consent, adult, profileConsent);
        if (!active.current) return;
        setLineFormOpen(true);
        if (typeof result.displayName !== 'string' || !result.displayName.trim() || typeof result.continuation !== 'string' || !result.continuation) {
          setMessage('LINEの表示名を読み込めませんでした。お名前を手入力してください。');
          return;
        }
        setLinePrefill(result.continuation);
        setName(result.displayName.slice(0, 120));
        setPrefillStatus('LINEの表示名を入力しました。本名とは限らないので、ご登録のお名前に編集できます。');
      } else if (action === 'email-send') {
        const result = await registrationApi.requestEmail({ name: name.trim(), email: email.trim(), invite, consent, adult });
        if (!active.current) return;
        if (!result.draftId) throw new Error('確認コードの送信を確認できませんでした。');
        setEmailDraftId(result.draftId);
        setCode('');
        const time = Date.now();
        setNow(time); setResendAt(time + 60_000);
      } else if (action === 'email-verify') {
        const result = await registrationApi.verifyEmail(email.trim(), emailDraftId, code);
        if (!result.token) throw new Error('認証の結果を確認できませんでした。');
        if (active.current) await onSession(result.token);
      } else if (action === 'send') {
        const result = await registrationApi.requestLine({ name: name.trim(), email: email.trim(), invite, consent, adult, lineConsent, mailConsent }, draft);
        if (!active.current) return;
        if (!result.draftId || !result.browserToken) throw new Error('確認コードの送信を確認できませんでした。');
        setDraft(result); setVerified(false); setCode('');
        const time = Date.now();
        setNow(time); setResendAt(time + 60_000);
      } else if (action === 'google') {
        const result = await registerWithGoogle(consent, adult, invite);
        if (active.current) await onSession(result.token);
      } else if (draft) {
        const result = await registerWithLine(draft, verified ? undefined : code, () => {
          if (active.current) { setVerified(true); setCode(''); }
        }, linePrefill || undefined);
        if (active.current) await onSession(result.token);
      }
    } catch (error) {
      if (active.current) {
        if (action === 'line-prefill') {
          setLineFormOpen(true);
          setLinePrefill('');
          setMessage('LINEの表示名を読み込めなかったので、お名前を手入力してください。');
        } else {
          setMessage(error instanceof Error ? error.message : '登録を完了できませんでした。');
        }
      }
    } finally {
      pending.current = false;
      if (active.current) setBusy(null);
    }
  }

  function resetEmail() {
    if (pending.current) return;
    setEmailOpen(false); setEmailDraftId(''); setName(''); setEmail(''); setResendAt(0); setCode(''); setMessage('');
  }

  function resetLine() {
    if (pending.current) return;
    setLineOpen(false); setLineFormOpen(false); setProfileConsent(false); setPrefillStatus(''); setLinePrefill('');
    setName(''); setEmail(''); setLineConsent(false); setMailConsent(false);
    setDraft(undefined); setVerified(false); setResendAt(0); setCode(''); setMessage('');
  }

  return <View style={s.page} testID="native-registration">
    <Pressable onPress={onClose} disabled={busy !== null} accessibilityRole="button" style={s.textButton}>
      <Text style={s.link}>‹ ログイン画面に戻る</Text>
    </Pressable>
    <Text accessibilityRole="header" style={s.title}>新規会員登録</Text>
    <Text style={s.copy}>本人認証が終わるとアプリに戻ります。プロフィールは登録後にマイページで設定できます。</Text>
    {invite ? <Text style={s.note}>紹介リンクから登録しています。</Text> : <Text style={s.note}>招待コードは不要です。</Text>}
    {!options && !optionsError && <ActivityIndicator color={AppColors.blue} accessibilityLabel="登録方法を確認中" />}
    {optionsError && <>
      <Text style={s.message} accessibilityLiveRegion="polite">登録方法を確認できませんでした。通信を確認してください。</Text>
      <Pressable accessibilityRole="button" onPress={() => { setOptionsError(false); setLoadSequence(loadSequence + 1); }} style={s.textButton}><Text style={s.link}>再読み込み</Text></Pressable>
    </>}
    {options && !options.google && !options.line && !options.email && <Text style={s.message}>アプリ版の新規登録は現在ご利用いただけません。</Text>}
    {options && (options.google || options.line || options.email) && <>
      <View style={s.consentBox}>
        <View style={s.legal}>
          <Pressable accessibilityRole="link" onPress={() => onLegal('/terms')} disabled={busy !== null} style={s.textButton}><Text style={s.link}>利用規約</Text></Pressable>
          <Pressable accessibilityRole="link" onPress={() => onLegal('/privacy')} disabled={busy !== null} style={s.textButton}><Text style={s.link}>プライバシーポリシー</Text></Pressable>
        </View>
        <Check value={adult} onChange={setAdult} disabled={Boolean(busy || hasDraft)} label="20歳以上です" />
        <Check value={consent} onChange={setConsent} disabled={Boolean(busy || hasDraft)} label="利用規約・プライバシーポリシーに同意する" />
      </View>
      {!lineOpen && !emailOpen && <>
        {options.google && <Action label="Googleで登録" logo="google" disabled={!allowed || Boolean(busy)} busy={busy === 'google'} onPress={() => void run('google')} />}
        {options.line && <Action label="LINEで登録" logo="line" disabled={!allowed || Boolean(busy)} onPress={() => { setLineOpen(true); setLineFormOpen(!options.linePrefill); setMessage(''); }} />}
        {options.email && <Action label="メールで登録" logo="email" disabled={!allowed || Boolean(busy)} onPress={() => { setEmailOpen(true); setMessage(''); }} />}
      </>}
      {options.email && emailOpen && <View style={s.form}>
        <Text accessibilityRole="header" style={s.formTitle}>メールで新規登録</Text>
        {!emailDraftId ? <>
          <Text style={s.label}>お名前（必須）</Text>
          <TextInput accessibilityLabel="お名前" style={s.input} value={name} onChangeText={setName} maxLength={120} editable={!busy} autoComplete="name" />
          <Text style={s.label}>メールアドレス（必須）</Text>
          <TextInput accessibilityLabel="登録するメールアドレス" style={s.input} value={email} onChangeText={setEmail} maxLength={254} editable={!busy} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
          {!!message && <Text style={s.message} accessibilityLiveRegion="polite">{message}</Text>}
          <Action label="確認コードを送る" disabled={!profileAllowed || Boolean(busy)} busy={busy === 'email-send'} onPress={() => void run('email-send')} />
        </> : <>
          <Text style={s.copy}>登録できるメールアドレスには6桁のコードが届きます。コードは10分間有効です。登録済みの場合はログイン画面からお進みください。</Text>
          <Text style={s.label}>{email.trim()}</Text>
          <TextInput accessibilityLabel="6桁の確認コード" style={[s.input, s.code]} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} maxLength={6} keyboardType="number-pad" autoComplete="one-time-code" editable={!busy} />
          {!!message && <Text style={s.message} accessibilityLiveRegion="polite">{message}</Text>}
          <Action label="確認して登録する" disabled={Boolean(busy) || code.length !== 6} busy={busy === 'email-verify'} onPress={() => void run('email-verify')} />
          <Pressable accessibilityRole="button" disabled={Boolean(busy) || retrySeconds > 0} onPress={() => void run('email-send')} style={s.textButton}><Text style={retrySeconds > 0 ? s.note : s.link}>{retrySeconds > 0 ? `${retrySeconds}秒後に再送できます` : '確認コードを再送する'}</Text></Pressable>
        </>}
        <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={resetEmail} style={s.textButton}><Text style={s.link}>メール登録を中断・入力し直す</Text></Pressable>
      </View>}
      {options.line && lineOpen && <View style={s.form}>
        <Text accessibilityRole="header" style={s.formTitle}>LINEで登録</Text>
        {options.linePrefill && !lineFormOpen && <>
          <Text style={s.copy}>先にLINEで認証すると、表示名をお名前の候補として使えます。写真やメールアドレスは使いません。</Text>
          <Check value={profileConsent} onChange={setProfileConsent} disabled={Boolean(busy)} label={prefillDisclosure} />
          <Action label="LINEで認証して表示名を読み込む" logo="line" disabled={!allowed || !profileConsent || Boolean(busy)} busy={busy === 'line-prefill'} onPress={() => void run('line-prefill')} />
          <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={() => { setLineFormOpen(true); setLinePrefill(''); setMessage(''); }} style={s.textButton}><Text style={s.link}>名前・メールを手入力する</Text></Pressable>
        </>}
        {lineFormOpen && <>
        <Text style={s.copy}>アプリでメールを確認したあと、LINEの画面で本人認証します。</Text>
        {!!prefillStatus && !draft && <Text style={s.copy} accessibilityLiveRegion="polite">{prefillStatus}</Text>}
        {!draft && <>
          <Text style={s.label}>お名前（必須）</Text>
          <TextInput accessibilityLabel="お名前" style={s.input} value={name} onChangeText={setName} maxLength={120} editable={!busy} autoComplete="name" />
          <Text style={s.label}>メールアドレス（必須）</Text>
          <TextInput accessibilityLabel="登録するメールアドレス" style={s.input} value={email} onChangeText={setEmail} maxLength={254} editable={!busy} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
          <Check value={lineConsent} onChange={setLineConsent} disabled={Boolean(busy)} label={linePrefill ? confirmedLineDisclosure : lineDisclosure} />
          <Check value={mailConsent} onChange={setMailConsent} disabled={Boolean(busy)} label="メールでメッセージ・オファー・おすすめ案件のお知らせを受け取る（任意）" />
          <Action label="確認コードを送る" disabled={!lineAllowed || Boolean(busy)} busy={busy === 'send'} onPress={() => void run('send')} />
        </>}
        {draft && !verified && <>
          <Text style={s.copy}>{email.trim()} に届いた6桁の確認コードを入力してください。コードは10分間有効です。</Text>
          {!!linePrefill && <Text style={s.copy}>登録する名前：{name.trim()}。確定後は、表示名を読み込んだのと同じLINEで確認します。</Text>}
          <TextInput accessibilityLabel="6桁の確認コード" style={[s.input, s.code]} value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} maxLength={6} keyboardType="number-pad" autoComplete="one-time-code" editable={!busy} />
          <Action label={linePrefill ? '内容を確認して登録する' : 'メールを確認してLINEへ進む'} logo="line" disabled={Boolean(busy) || code.length !== 6} busy={busy === 'line'} onPress={() => void run('line')} />
          <Pressable accessibilityRole="button" disabled={Boolean(busy) || retrySeconds > 0} onPress={() => void run('send')} style={s.textButton}><Text style={retrySeconds > 0 ? s.note : s.link}>{retrySeconds > 0 ? `${retrySeconds}秒後に再送できます` : '確認コードを再送する'}</Text></Pressable>
        </>}
        {verified && <>
          <Text style={s.copy}>メール確認済みです。LINEの本人認証が終わるまで登録は完了しません。</Text>
          <Action label={linePrefill ? '同じLINEアカウントで登録を続ける' : 'LINEの本人認証を続ける'} logo="line" disabled={Boolean(busy)} busy={busy === 'line'} onPress={() => void run('line')} />
        </>}
        </>}
        <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={resetLine} style={s.textButton}><Text style={s.link}>LINE登録を中断・入力し直す</Text></Pressable>
      </View>}
    </>}
    {!emailOpen && !!message && <Text style={s.message} accessibilityLiveRegion="polite">{message}</Text>}
  </View>;
}

function Check({ label, value, onChange, disabled }: {label: string; value: boolean; onChange: (next: boolean) => void; disabled: boolean}) {
  return <Pressable accessibilityRole="checkbox" aria-checked={value} accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} onPress={() => onChange(!value)} disabled={disabled} style={s.checkRow}>
    <View accessible={false} style={[s.box, value && s.boxOn]}><Text style={s.checkMark}>{value ? '✓' : ''}</Text></View>
    <Text style={s.checkLabel}>{label}</Text>
  </Pressable>;
}

function Action({ label, logo, onPress, disabled, busy = false }: { label: string; logo?: 'google' | 'line' | 'email'; onPress: () => void; disabled: boolean; busy?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy }} accessibilityLabel={label} onPress={onPress} disabled={disabled}
    style={({ pressed }) => [s.button, logo === 'google' && s.google, logo === 'line' && s.line, pressed && s.pressed, disabled && s.dim]}>
    {busy ? <ActivityIndicator color={logo === 'google' ? AppColors.ink : AppColors.white} /> : <>
      {!!logo && <Image source={logo === 'google' ? googleLogo : logo === 'line' ? lineLogo : emailLogo} style={logo === 'google' ? s.googleIcon : s.lineIcon} contentFit="contain" alt="" accessible={false} />}
      <Text style={[s.buttonText, logo === 'google' && s.googleText]}>{label}</Text>
    </>}
  </Pressable>;
}

const s = StyleSheet.create({
  page: { gap: 14, paddingBottom: 28 },
  title: { color: AppColors.ink, fontSize: 28, fontWeight: '800', lineHeight: 38 },
  form: { gap: 10, backgroundColor: AppColors.paper, borderRadius: 14, padding: 12 },
  formTitle: { color: AppColors.ink, fontSize: 21, fontWeight: '800' },
  label: { color: AppColors.ink, fontSize: 15, fontWeight: '700' },
  copy: { color: AppColors.ink, fontSize: 15, lineHeight: 24 },
  note: { color: AppColors.muted, fontSize: 14, lineHeight: 22 },
  legal: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  consentBox: { padding: 12, gap: 2, borderRadius: 14, backgroundColor: AppColors.paper },
  textButton: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 15, lineHeight: 24, fontWeight: '700', color: '#155CB5' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 10, paddingVertical: 10, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: AppColors.blueDark, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  boxOn: { backgroundColor: AppColors.blueDark },
  checkMark: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', lineHeight: 20 },
  checkLabel: { flex: 1, color: AppColors.ink, fontSize: 14, lineHeight: 22 },
  input: { minHeight: 50, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: AppColors.line, color: AppColors.ink, fontSize: 17 },
  code: { fontSize: 22, textAlign: 'center', letterSpacing: 8 },
  button: { minHeight: 56, flexDirection: 'row', borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 8, backgroundColor: '#155CB5' },
  google: { backgroundColor: '#F2F2F2' },
  line: { backgroundColor: '#067B35' },
  lineIcon: { width: 28, height: 28, flexShrink: 0 },
  googleIcon: { width: 21, height: 21, flexShrink: 0 },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  googleText: { color: '#1F1F1F' },
  dim: { opacity: 0.56 },
  pressed: { opacity: 0.82 },
  message: { color: '#B12A31', fontSize: 15, lineHeight: 23, fontWeight: '700' },
});
