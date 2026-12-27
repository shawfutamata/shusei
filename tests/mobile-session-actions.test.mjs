// 端末・サーバーの失敗を差し替え、ログアウトの順番と再試行を確認する。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSignOut } from '../mobile/src/lib/session-actions.ts';

const fail = () => { throw new Error('fixture failure'); };

test('二重タップしても、通知解除・セッション失効・端末削除を一度だけ順に行う', async () => {
  const calls = [];
  const signOut = createSignOut({
    unregisterPush: async () => { calls.push('unregister'); },
    revokeSession: async () => { calls.push('revoke'); },
    clearToken: async () => { calls.push('clear'); },
    finish: () => calls.push('finish'),
  });
  const first = signOut();
  assert.equal(signOut(), first);
  await first;
  assert.deepEqual(calls, ['unregister', 'revoke', 'clear', 'finish']);
});

test('オフラインでサーバーに届かなくても、端末のログインは解除できる', async () => {
  const calls = [];
  const signOut = createSignOut({
    unregisterPush: async () => { calls.push('unregister'); fail(); },
    revokeSession: async () => { calls.push('revoke'); fail(); },
    clearToken: async () => { calls.push('clear'); },
    finish: () => calls.push('finish'),
  });
  await signOut();
  assert.deepEqual(calls, ['unregister', 'revoke', 'clear', 'finish']);
});

test('端末トークンの削除失敗は成功と見せず、再試行できる', async () => {
  let attempts = 0;
  let finished = 0;
  const signOut = createSignOut({
    unregisterPush: async () => undefined,
    revokeSession: async () => undefined,
    clearToken: async () => { if (++attempts === 1) fail(); },
    finish: () => { finished++; },
  });
  await assert.rejects(signOut(), /端末のログイン情報を削除できませんでした/);
  assert.equal(finished, 0);
  await signOut();
  assert.equal(finished, 1);
  assert.equal(attempts, 2);
});

test('temporary network and 503 errors retain token, retry verifies identity; 401 clears', async () => {
  const { restoreSavedSession, SessionHttpError } = await import('../mobile/src/lib/session-actions.ts');
  let cleared = 0;
  const base = {getToken:async()=> 'fixture',clear:async()=>{cleared++}};
  for (const error of [new TypeError('offline'),new SessionHttpError('server error',503),new SessionHttpError('rate limit',429),new SessionHttpError('forbidden',403)]) {
    assert.deepEqual(await restoreSavedSession({...base,verify:async()=>{throw error}}),{state:'retry'});
  }
  assert.equal(cleared,0);
  assert.deepEqual(await restoreSavedSession({...base,verify:async()=>({member:'fixture'})}),{state:'ready',value:{member:'fixture'}});
  assert.deepEqual(await restoreSavedSession({...base,verify:async()=>{throw new SessionHttpError('expired',401)}}),{state:'anonymous'});
  assert.equal(cleared,1);
});

test('an expired response for a replaced session never clears the new token',async()=>{
 const {restoreSavedSession,SessionHttpError}=await import('../mobile/src/lib/session-actions.ts');
 let token='old',cleared=0;
 const result=await restoreSavedSession({getToken:async()=>token,verify:async()=>{token='new';throw new SessionHttpError('expired',401)},clear:async()=>{cleared++;token=null}});
 assert.deepEqual(result,{state:'retry'});assert.equal(token,'new');assert.equal(cleared,0);
});
