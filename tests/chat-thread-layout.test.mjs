import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const board = readFileSync(new URL('../app/BoardClient.tsx', import.meta.url), 'utf8');
const chat = readFileSync(new URL('../app/IntroductionChat.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const mobile = readFileSync(new URL('../mobile/src/app/thread.tsx', import.meta.url), 'utf8');

const threadModal = board.slice(board.indexOf("{modal === 'thread'"), board.indexOf('{cropSource &&'));
assert.ok(threadModal.length > 0, 'やり取りの画面が存在する');
assert.match(threadModal, /identity=\{<ThreadIdentity thread=\{openChat\} \/>\}/, '上の帯に相手の顔と名前を出す');
assert.doesNotMatch(threadModal, /<Modal full/, 'やり取りはいつものシート高さにして下のメニューと重ねない');
assert.match(threadModal, /<ThreadIntro thread=\{openChat\}/, '本文の先頭に紹介欄を置く');
assert.match(threadModal, /heading=\{false\} embedded/, '会話欄は紹介欄の下に埋め込む');
assert.doesNotMatch(threadModal, /thread-subject/, '大きな案件見出しは出さない');
assert.doesNotMatch(threadModal, /lead=\{openChat\.kind === 'dm'/, '説明文を見出しの下に置かない');

assert.match(board, /function ThreadIdentity/, '帯の相手表示がある');
assert.match(board, /プロフィールを見る/, '紹介欄からプロフィールへ進める');
assert.match(board, /さんとのやり取りです。<br \/>ほかの会員には見えません。/, '案内文は紹介欄に置く');
assert.match(chat, /embedded = false/, '受け箱の会話欄はそのまま残す');
assert.match(css, /\.modal\.is-chat \.modal-top/, 'やり取りの帯を詰める');
assert.match(css, /\.thread-intro \{[^}]*align-items:center;/, '紹介欄は中央揃え');
assert.match(css, /\.thread-profile-button \{[^}]*min-height:44px;/, 'プロフィールボタンは押しやすい高さ');
assert.match(css, /\.thread-identity small \{[^}]*text-overflow:ellipsis;[^}]*white-space:nowrap;/, '案件名は1行で省略する');
assert.match(css, /\.chat\.is-embedded \.chat-list \{[^}]*max-height:none;/, '埋め込み会話は本文と一緒に動かす');
assert.match(css, /\.chat-when \{[^}]*white-space:nowrap;/, '日時は折り返さない');

assert.match(mobile, /styles\.chatHeader/, 'アプリも上の帯に相手を出す');
assert.match(mobile, /styles\.intro/, 'アプリも本文先頭に紹介欄を置く');
assert.match(mobile, /プロフィールを見る/, 'アプリの紹介欄からプロフィールへ進める');
assert.match(mobile, /さんとのやり取りです。[\s\S]*ほかの会員には見えません。/, 'アプリの案内文は紹介欄に置く');
assert.doesNotMatch(mobile, /BackBar title=\{direct \? `\$\{partner\}さんとのやり取り`/, 'アプリの大きな見出しは出さない');
assert.match(mobile, /messageApi\.send/, '送信はそのまま残す');
assert.match(mobile, /IMAGE_DAYS/, '画像の保存案内はそのまま残す');
assert.match(mobile, /inputText: \{[^}]*textAlign: 'left'/, '入力欄の文字は左から書く');
assert.doesNotMatch(mobile, /inputText: \{[^}]*textAlign: 'center'/, '入力欄を中央揃えにしない');

console.log('PASS: やり取り画面の帯・紹介欄・既存機能の維持');
