// Android でヘッダーがステータスバーに重ならないこと。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { topSafeInset } from '../mobile/src/lib/top-safe-inset.ts';

assert.equal(topSafeInset(47, 'ios', 0), 47);
assert.equal(topSafeInset(24, 'android', 24), 48);
assert.equal(topSafeInset(52, 'android', 24), 52);
assert.equal(topSafeInset(0, 'android', 28), 48);
assert.equal(topSafeInset(0, 'android', 0), 48);
assert.equal(topSafeInset(0, 'web', 0), 0);
assert.equal(topSafeInset(0, 'ios', 20), 0);

const chrome = readFileSync(resolve('mobile/src/components/chrome.tsx'), 'utf8');
const thread = readFileSync(resolve('mobile/src/app/thread.tsx'), 'utf8');
const adSheet = readFileSync(resolve('mobile/src/lib/ad-sheet.tsx'), 'utf8');
const login = readFileSync(resolve('mobile/src/app/index.tsx'), 'utf8');

assert.match(chrome, /from 'react-native-safe-area-context'/);
assert.doesNotMatch(chrome, /<SafeAreaView/);
assert.doesNotMatch(chrome, /SafeAreaView,/);
assert.match(chrome, /topSafeInset/);
assert.match(chrome, /paddingTop: top/);
assert.match(chrome, /safe: \{ flex: 1, backgroundColor: '#FFFFFF' \}/);
assert.match(chrome, /scrollHost: \{ flex: 1, backgroundColor: AppColors.paper \}/);
assert.match(chrome, /Platform\.OS === 'android' \? \['top', 'left', 'right'\]/);
assert.match(thread, /topSafeInset/);
assert.match(thread, /paddingTop: top/);
assert.match(thread, /safe: \{ flex: 1, backgroundColor: '#FFFFFF' \}/);
assert.match(adSheet, /paddingTop: topInset/);
assert.match(login, /useTopSafeInset/);
