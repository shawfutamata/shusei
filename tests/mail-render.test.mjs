import assert from 'node:assert/strict';
import test from 'node:test';
import {
  audienceFilterSql, cleanMailDraft, formatJst, parseJstDateTime, readUnsubscribeBody,
  readUnsubscribeToken, renderCampaignMail, signUnsubscribeToken,
} from '../app/mail-render.ts';

test('unsubscribe token rejects tampering', async () => {
  const token = await signUnsubscribeToken('local_seedy', 'test-pepper');
  assert.equal(await readUnsubscribeToken(token, 'test-pepper'), 'local_seedy');
  assert.equal(await readUnsubscribeToken(token, 'other-pepper'), '');
  assert.equal(await readUnsubscribeToken(`${token}x`, 'test-pepper'), '');
  assert.equal(await readUnsubscribeToken('not-a-token', 'test-pepper'), '');
});

test('campaign html escapes body and keeps line breaks', () => {
  const rendered = renderCampaignMail({
    subject: '件名<script>',
    body: '1行目\n2行目 <b>太字にしない</b>',
    ctaLabel: 'LINE連携を設定する',
    ctaUrl: 'https://tasuki.club/settings/line',
    unsubscribeUrl: 'https://tasuki.club/mail/unsubscribe?token=abc',
    serviceName: 'TASUKI',
    settingsUrl: 'https://tasuki.club/settings/mail',
  });
  assert.match(rendered.html, /1行目<br>2行目/);
  assert.doesNotMatch(rendered.html, /<script>|<b>/);
  assert.match(rendered.html, /LINE連携を設定する/);
  assert.match(rendered.html, /List-Unsubscribe|配信を停止する/);
  assert.match(rendered.text, /配信を停止する: https:\/\/tasuki.club\/mail\/unsubscribe\?token=abc/);
});

test('button is omitted unless both label and https url exist', () => {
  assert.throws(() => cleanMailDraft({ subject: '件名', body: '本文', ctaLabel: '開く', ctaUrl: '', audience: 'active' }), /両方/);
  assert.throws(() => cleanMailDraft({ subject: '件名', body: '本文', ctaLabel: '', ctaUrl: 'http://tasuki.club', audience: 'active' }), /https/);
  const draft = cleanMailDraft({ subject: '件名', body: '本文', ctaLabel: '', ctaUrl: '', audience: 'line_unlinked' });
  assert.equal(draft.audience, 'line_unlinked');
});

test('audience filter keeps active opted-in members only', () => {
  for (const audience of ['active', 'line_unlinked', 'line_linked']) {
    const sql = audienceFilterSql(audience);
    assert.match(sql, /mail_on_newsletter = 1/);
    assert.match(sql, /membership_status = 'active'/);
    assert.doesNotMatch(sql, /canceled/);
  }
  assert.match(audienceFilterSql('line_unlinked'), /NOT EXISTS \(SELECT 1 FROM line_accounts/);
  assert.match(audienceFilterSql('line_linked'), /EXISTS \(SELECT 1 FROM line_accounts/);
  assert.doesNotMatch(audienceFilterSql('active'), /line_accounts/);
});

test('one-click post confirms and a bare post does not', () => {
  assert.equal(readUnsubscribeBody('application/x-www-form-urlencoded', 'List-Unsubscribe=One-Click', 'tok').confirm, true);
  assert.equal(readUnsubscribeBody('application/x-www-form-urlencoded', 'confirm=stop&token=tok', '').oneClick, false);
  assert.equal(readUnsubscribeBody('application/x-www-form-urlencoded', 'confirm=stop&token=tok', '').confirm, true);
  assert.equal(readUnsubscribeBody('text/plain', 'token=tok', 'tok').confirm, false);
});

test('schedule time is interpreted as Japan time', () => {
  assert.equal(parseJstDateTime('2026-12-20T09:00'), '2026-12-20T00:00:00.000Z');
  assert.equal(parseJstDateTime('2026/12/20 09:00'), '');
  assert.match(formatJst('2026-12-20T00:00:00.000Z'), /2026年12月20日 09:00/);
});
