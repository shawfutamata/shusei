// メッセージ到着の知らせは青系にし、広告バナーの橙は残す。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const home = readFileSync(resolve('mobile/src/app/(tabs)/index.tsx'), 'utf8');
const tabs = readFileSync(resolve('mobile/src/app/(tabs)/_layout.tsx'), 'utf8');
const messages = readFileSync(resolve('mobile/src/app/(tabs)/messages.tsx'), 'utf8');
const profile = readFileSync(resolve('mobile/src/app/(tabs)/profile.tsx'), 'utf8');
const css = readFileSync(resolve('app/globals.css'), 'utf8');

assert.match(home, /alert: \{[^}]*backgroundColor: AppColors\.blue/);
assert.match(home, /freeCta: \{[^}]*backgroundColor: AppColors\.accent/);
assert.match(tabs, /tabBarBadgeStyle: \{ backgroundColor: AppColors\.blue/);
assert.match(messages, /badge: \{[^}]*backgroundColor: AppColors\.blue/);
assert.match(profile, /badge: \{[^}]*backgroundColor: AppColors\.blue/);
assert.match(css, /\.offer-alert \{[^}]*background:linear-gradient\(135deg,#0f5fc4,#1478d6\)/);
assert.match(css, /\.nav-badge \{[^}]*background:var\(--blue\)/);
assert.match(css, /\.message-unread \{[^}]*background:var\(--blue\)/);
assert.match(css, /\.message-row\.is-unread \{[^}]*var\(--blue\)/);
assert.match(css, /\.ad-entry-open \{[^}]*background:var\(--accent\)/);
assert.match(css, /\.chat-opener-kind b \{[^}]*background:#0f5fc4/);
