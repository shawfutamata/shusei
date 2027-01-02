import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { createContext, PropsWithChildren, useCallback, useRef, useState, type RefObject } from 'react';
import { Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View, type RefreshControlProps, type TextInputProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { RemoteImage } from '@/components/remote-image';
import { AppColors } from '@/constants/app';
import { serviceName } from '@/constants/brand';
import { useBoard } from '@/lib/board-store';
import { followNoticeApi } from '@/lib/follow-notifications';
import { topSafeInset } from '@/lib/top-safe-inset';
import mark from '@/assets/mark.png';

export const ScreenScrollContext = createContext<RefObject<ScrollView | null> | null>(null);

// 標準の SafeAreaView は Android ではただの View になる。edge-to-edge では
// ヘッダーがステータスバーへ潜るので、inset を自分で足す。
export function AppSafeArea({ children, style, edges }: PropsWithChildren<{ style?: object; edges?: readonly Edge[] }>) {
  const insets = useSafeAreaInsets();
  const wants = (edge: Edge) => !edges || edges.includes(edge);
  const top = wants('top') ? topSafeInset(insets.top, Platform.OS, StatusBar.currentHeight) : 0;
  return (
    <View style={[style, {
      paddingTop: top,
      paddingBottom: wants('bottom') ? insets.bottom : 0,
      paddingLeft: wants('left') ? insets.left : 0,
      paddingRight: wants('right') ? insets.right : 0,
    }]}>
      {children}
    </View>
  );
}

export function AppHeader({ searchActive = false, searchBorderless = false }: { searchActive?: boolean; searchBorderless?: boolean }) {
  const { stats } = useBoard();
  const name = stats?.displayName || '';
  const [unread,setUnread]=useState(0);
  useFocusEffect(useCallback(()=>{let active=true;const load=()=>void followNoticeApi.load(true).then(v=>{if(active)setUnread(v.unread)}).catch(()=>undefined);load();const timer=setInterval(load,60000);return()=>{active=false;clearInterval(timer)}},[stats?.memberId]));
  return (
    <View style={styles.header}>
      <Pressable style={styles.brand} onPress={() => router.navigate('/(tabs)')} accessibilityRole="button" accessibilityLabel="ホーム">
        <Image source={mark} style={styles.mark} contentFit="contain" alt="" />
        <Text style={styles.brandName}>{serviceName}</Text>
      </Pressable>
      <Pressable style={[styles.search, searchActive && styles.searchActive, searchBorderless && !searchActive && styles.searchBorderless]} onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="案件を探す">
        <Ionicons name="search" size={16} color={searchActive ? AppColors.blue : '#41638F'} />
        <Text style={[styles.searchText, searchActive && styles.searchTextActive]}>案件を探す</Text>
      </Pressable>
      <Pressable onPress={()=>router.push('/notifications')} accessibilityRole="button" accessibilityLabel={unread?`通知 未読${unread}件`:'通知'} style={{alignItems:'center',justifyContent:'center',minWidth:35,height:42}}><Ionicons name="notifications-outline" size={22} color={AppColors.blueDark}/><Text style={{fontSize:10,fontWeight:'800',color:AppColors.blueDark}}>通知</Text>{unread>0&&<Text style={{position:'absolute',top:0,right:-2,color:'#fff',backgroundColor:'#e04848',paddingHorizontal:3,borderRadius:8,fontSize:9}}>{unread>99?'99+':unread}</Text>}</Pressable>
      <Pressable onPress={() => router.push('/profile-edit')} accessibilityRole="button" accessibilityLabel="プロフィール設定">
        <View style={styles.avatar}>
          {stats?.avatarUrl
            ? <RemoteImage path={stats.avatarUrl} style={styles.avatarImage} alt="" />
            : <Text style={styles.avatarText}>{name.slice(0, 1) || '・'}</Text>}
        </View>
      </Pressable>
    </View>
  );
}

export function Screen({ children, refreshControl, header = false, white = false, searchActive = false, searchBorderless = false, onScroll, floatingAction = false }: PropsWithChildren<{ refreshControl?: React.ReactElement<RefreshControlProps>; header?: boolean; white?:boolean; searchActive?: boolean; searchBorderless?: boolean; floatingAction?: boolean; onScroll?: (event: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => void }>) {
  const scrollRef = useRef<ScrollView>(null);
  return (
    <ScreenScrollContext.Provider value={scrollRef}>
      <AppSafeArea style={[styles.safe,white&&{backgroundColor:'#fff'}]} edges={Platform.OS === 'android' ? ['top', 'left', 'right'] : undefined}>
        {header && <AppHeader searchActive={searchActive} searchBorderless={searchBorderless} />}
        <ScrollView ref={scrollRef} style={styles.scrollHost} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll, floatingAction && {paddingBottom:106}]} refreshControl={refreshControl} onScroll={onScroll} scrollEventThrottle={16}>{children}</ScrollView>
      </AppSafeArea>
    </ScreenScrollContext.Provider>
  );
}

export function PageHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }) {
  return (
    <View style={styles.heading}>
      <View style={{ flex: 1 }}>
        {!!eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
        <Text style={styles.title}>{title}</Text>
      </View>
      {action}
    </View>
  );
}

export function BackBar({ title, onBack, iconOnly = false, right }: { title: string; onBack?: () => void; iconOnly?: boolean; right?: React.ReactNode }) {
  const backButton = (
    <Pressable style={styles.backIconButton} onPress={onBack ?? (() => router.back())}
      accessibilityRole="button" accessibilityLabel="戻る"
      accessibilityHint={`${title}から前の画面に戻ります`}>
      <Ionicons name="chevron-back" size={26} color={AppColors.ink} accessible={false} />
    </Pressable>
  );
  return (
    <View>
      <View style={styles.backBar}>
        {backButton}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      {!iconOnly && !!title && <Text style={styles.backTitle} accessibilityRole="header">{title}</Text>}
    </View>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return <View style={styles.empty}><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyText}>{text}</Text>{action}</View>;
}

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable style={[styles.primary, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button"><Text style={styles.primaryText}>{label}</Text></Pressable>;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>{children}</View>;
}

export function TextField({ label, multiline, ...inputProps }: {
  label: string;
} & Pick<TextInputProps, 'value' | 'onChangeText' | 'placeholder' | 'multiline' | 'accessibilityLabel' | 'editable' | 'returnKeyType' | 'submitBehavior' | 'blurOnSubmit' | 'onSubmitEditing'>) {
  return (
    <Field label={label}>
      <TextInput {...inputProps} placeholderTextColor="#8A97AB" multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} style={[styles.input, multiline && styles.textarea]} />
    </Field>
  );
}

export function ChoicePicker({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value)?.label ?? '選択してください';
  return (
    <Field label={label}>
      <Pressable style={styles.input} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={styles.pickerValue}>{current}</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <AppSafeArea style={styles.safe}>
          <BackBar title={label} onBack={() => setOpen(false)} />
          <ScrollView contentContainerStyle={styles.scroll}>
            {options.map((option) => (
              <Pressable key={option.value || 'empty'} style={[styles.option, option.value === value && styles.optionOn]} onPress={() => { onChange(option.value); setOpen(false); }}>
                <Text style={[styles.optionText, option.value === value && styles.optionTextOn]}>{option.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </AppSafeArea>
      </Modal>
    </Field>
  );
}

export function Avatar({ path, name, size = 40 }: { path?: string; name: string; size?: number }) {
  return (
    <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>
      {path ? <RemoteImage path={path} style={{ width: size, height: size }} alt="" /> : <Text style={styles.faceText}>{name.slice(0, 1) || '・'}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollHost: { flex: 1, backgroundColor: AppColors.paper },
  scroll: { padding: 16, paddingBottom: 36, gap: 14 },
  header: { minHeight: 60, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 5, borderBottomWidth: 1, borderBottomColor: AppColors.line, backgroundColor: '#fff' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mark: { width: 32, height: 32 },
  brandName: { color: AppColors.ink, fontSize: 16, fontWeight: '800', letterSpacing: 0.4 },
  search: { marginLeft: 'auto', height: 38, paddingLeft: 11, paddingRight: 13, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#D7E0ED', borderRadius: 999, backgroundColor: '#fff' },
  searchBorderless: { borderColor: 'transparent' },
  searchActive: { borderColor: AppColors.blue, backgroundColor: '#E6F0FD' },
  searchText: { color: '#41638F', fontSize: 12.5, fontWeight: '900', letterSpacing: -0.2 },
  searchTextActive: { color: AppColors.blue },
  avatar: { width: 34, height: 34, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: '#E9F0FB' },
  avatarImage: { width: 34, height: 34 },
  avatarText: { color: '#41638F', fontSize: 13, fontWeight: '800' },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  eyebrow: { color: AppColors.blue, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: AppColors.ink, fontSize: 24, lineHeight: 32, fontWeight: '800' },
  backBar: { minHeight: 48, marginTop: -16, marginLeft: -8, marginRight: -16, paddingRight: 16, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: AppColors.line },
  backIconButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  backTitle: { color: AppColors.ink, fontSize: 24, lineHeight: 32, fontWeight: '800' },
  empty: { padding: 22, gap: 6, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#CBD5E1', borderRadius: 14, backgroundColor: '#fff' },
  emptyTitle: { color: AppColors.ink, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: AppColors.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  primary: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.blue },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  field: { gap: 6 },
  label: { color: '#39475C', fontSize: 13, fontWeight: '800' },
  input: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: '#D5DCE7', borderRadius: 10, backgroundColor: '#fff', color: AppColors.ink, fontSize: 15 },
  pickerValue: { color: AppColors.ink, fontSize: 15 },
  textarea: { minHeight: 110, paddingTop: 12 },
  option: { minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: AppColors.line, borderRadius: 10, backgroundColor: '#fff' },
  optionOn: { borderColor: AppColors.blue, backgroundColor: AppColors.paleBlue },
  optionText: { color: AppColors.ink, fontSize: 15 },
  optionTextOn: { color: AppColors.blueDark, fontWeight: '800' },
  face: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9F0FB' },
  faceText: { color: '#41638F', fontWeight: '800' },
});
