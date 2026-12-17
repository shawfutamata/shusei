import { Redirect } from 'expo-router';

/** ディープリンクが画面として開いたときも、ログイン画面へ戻す。 */
export default function AuthReturn() {
  return <Redirect href="/" />;
}
