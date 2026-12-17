import { Redirect } from 'expo-router';
import { View } from 'react-native';

/** ディープリンクが画面として開いたときも、ログイン画面へ戻す。 */
export default function AuthReturn() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <Redirect href="/" />
    </View>
  );
}
