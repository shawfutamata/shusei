import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messagePinStorageKey, orderMessageThreads, readMessagePins, toggleMessagePin } from '../mobile/src/lib/message-pins.ts';

test('会員IDが違えば、記号や予約語に似たIDでも別のキーになる', () => {
  const ids = ['member-a', 'member.b', 'member:43', 'member_43', 'encoded-6d.65', 'members#1', '会員一', '会員二', '2-m'];
  assert.equal(new Set(ids.map(messagePinStorageKey)).size, ids.length);
  assert.equal(messagePinStorageKey('m/a'), 'member-hub-message-pins2-6d.2f.61');
  assert.notEqual(messagePinStorageKey('m/a'), messagePinStorageKey('2-6d.2f.61'));
  assert.notEqual(messagePinStorageKey('m/a'), messagePinStorageKey('6d.2f.61'));
});

test('保存値が壊れている場合は空、重複と不正な値は表示しない', () => {
  assert.deepEqual(readMessagePins(null), []);
  assert.deepEqual(readMessagePins('{broken'), []);
  assert.deepEqual(readMessagePins('{"a":"dm:a"}'), []);
  assert.deepEqual(readMessagePins('["dm:a","","intro:a","dm:a",null,2,"ad:a"]'), ['dm:a', 'intro:a', 'ad:a']);
});

test('固定済みが先頭に並び、未固定と固定の内部順を維持して解除できる', () => {
  const s = ['dm:a', 'intro:a', 'ad:a', 'dm:b'].map((key) => ({ key }));
  const pin = toggleMessagePin(toggleMessagePin([], 'intro:a'), 'dm:b');
  assert.deepEqual(orderMessageThreads(s, [...pin, 'ghost']).map((x) => x.key), ['dm:b', 'intro:a', 'dm:a', 'ad:a']);
  const released = toggleMessagePin(pin, 'dm:b');
  assert.deepEqual(orderMessageThreads(s, released).map((x) => x.key), ['intro:a', 'dm:a', 'ad:a', 'dm:b']);
  assert.deepEqual(s.map((x) => x.key), ['dm:a', 'intro:a', 'ad:a', 'dm:b']);
});
