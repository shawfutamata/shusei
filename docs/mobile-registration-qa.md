# iOS／Android の新規会員登録

- ログイン画面から「新規登録」→アプリ内の利用規約・プライバシーポリシー同意と20歳以上の確認。この年齢確認は**自己申告**で、公的証明書・生年月日の確認ではない。
- Googleはシステムの認証ブラウザだけで本人確認。LINEはアプリ内でお名前、メール、既存のLINEデータ同意文、任意のメール通知、確認コードを入力。LINEの本人認証だけをシステムブラウザで行う。「メールで登録」はアプリ内で名前・メールを入力し、6桁コードで所有を確認して登録完了。通常のメールコード**ログイン**とは別経路。本人確認メールとは別の通知・お知らせは、メール新規登録時には初期OFF。
- 認証が完了するとアプリの既存セッション処理へ戻る。プロフィールはマイページで設定できる。既存のWeb登録、招待URL、通常ログイン、ログアウトは引き続き別経路。紹介コードを受け取ったときは既存の紹介検証と保存を使い、既存会員の紹介元は変更しない。
- LINEのメール確認・任意の通知同意・LINEデータ取得元/同意記録は既存と同じ処理。Googleは規約に同意済みの登録下書き、検証済みのGoogleメール、照合を満たしてから登録。新しいDB列・テーブルやプロバイダーのコールバックURLは不要。
- 通常のログイン・Web登録と分け、`MOBILE_REGISTRATION_ENABLED` が未設定・falseならアプリの新規登録のみ無効。ONにするのは、まず本番から分離したQA Worker/D1だけ。Google・LINEの個別の認証設定、およびメール登録用の既存の送信設定も必要。設定・秘密値・本番・配信・審査に変更は加えない。

## 隔離検証

```sh
npm run typecheck
npm run lint
npm run build
node tests/mobile-registration-runtime.mjs
node tests/mobile-oauth-runtime.mjs
node tests/line-auth-integration.mjs
node tests/meeting-auth-integration.mjs
(cd mobile && ./node_modules/.bin/tsc --noEmit)
(cd mobile && EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:7494 ./node_modules/.bin/expo export --platform web --max-workers 1 --output-dir ../qa-signup-web)
CHROMIUM_PATH=/path/to/chromium node tests/mobile-registration-ui.mjs qa-signup-web
```

すべて架空のデータ。新規登録のテストは、Google・LINE・Resendを模擬し、メールだけでの登録・通常ログイン/Web/LINEとの確認コードの分離・再送制限・誤入力上限・一度限りの消費・既存会員に登録セッションを発行しないこと、本人確認前に会員が作られないこと、既存会員が新規登録で上書きされないこと、紹介、OTP、取り消し／再開、引換コードの再利用不可、フラグOFF時の既存Web登録とログインを確認する。

## 端末で次に確かめること

既存テスター向けの配信とは別に、明示許可された検証専用環境でのみ実施する。

1. iPhone・Androidの既存アプリから新規登録を開き、文字サイズ拡大／キーボード表示時も入力と戻る操作が重ならない。
2. GoogleとLINEの認証を既存のプロバイダー設定で完了し、ホームとマイページのプロフィール設定へ進める。
3. メール登録とLINE登録の確認メールの配送、間違ったコード、期限切れ、再送、LINE認証を中断して再開できることを確認。
4. 認証中断、期限切れ、既存会員、フラグOFFでセッションや会員データが意図せず変わらない。新規ログイン後、ログアウトして再ログインできる。
