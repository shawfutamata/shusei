import { Redirect } from 'expo-router';
// 旧会員機能URLは統合プロフィールの入口として維持する。
export default function AccountScreen(){return <Redirect href="/(tabs)/profile"/>;}
