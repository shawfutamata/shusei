// 既存の記録台帳から変更できる設定の、保護される操作と入力制約。
import { env } from 'cloudflare:workers';
import { DEFAULT_MEETING_VENUE, MAX_MEETING_TABLES } from '@/app/meeting/venue-types';
import { venueInput } from './meeting-venues';
import type { RecordKind } from './admin-record-catalog';

export const mailDraftOnly = "status = 'draft' AND sent_at = '' AND NOT EXISTS (SELECT 1 FROM mail_campaign_recipients WHERE campaign_id = mail_campaigns.id)";

export function recordConfigCanEdit(key: string, name: string, row: Record<string, unknown>) {
  if (key === 'meeting-venues' && name === 'website') return row.id !== DEFAULT_MEETING_VENUE;
  if (key === 'mail-campaigns') return row.status === 'draft' && !row.sent_at;
  if (key === 'meeting-network-cache') return row.status === 'ready' && Number(row.locked_until) === 0;
  if (key === 'meeting-venue-automation') return Number(row.enabled) === 0 && row.venue_id !== DEFAULT_MEETING_VENUE;
  return true;
}

export function recordConfigCanDelete(key: string, row: Record<string, unknown>) {
  if (key === 'meeting-venues') return row.id !== DEFAULT_MEETING_VENUE;
  if (key === 'meeting-venue-automation') return Number(row.enabled) === 0;
  if (key === 'meeting-network-cache') return row.status !== 'processing';
  if (key === 'mail-campaigns') return row.status === 'draft' && !row.sent_at;
  return undefined;
}

export function validateRecordConfig(key: string, id: string | null, values: Record<string, string | number>) {
  if (key === 'meeting-venues') {
    if (id === DEFAULT_MEETING_VENUE && 'website' in values) throw new Error('自動接続先は台帳では変更できません。');
    const venue = venueInput({ name: values.name ?? '会場', website: values.website ?? '', startTime: values.start_time ?? '11:30' });
    if ('name' in values) values.name = venue.name;
    if ('website' in values) values.website = venue.website;
  }
  if (key === 'meeting-operators') {
    const email = String(values.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new Error('担当者のメールアドレスを確認してください。');
    }
    values.email = email;
  }
  if (['meeting-automation', 'meeting-venue-automation', 'meeting-qr'].includes(key)) {
    if ('tables' in values && (Number(values.tables) < 1 || Number(values.tables) > MAX_MEETING_TABLES)) {
      throw new Error(`テーブル数は1〜${MAX_MEETING_TABLES}にしてください。`);
    }
    if ('minutes' in values && (Number(values.minutes) < 0 || Number(values.minutes) > 180)) {
      throw new Error('締切は開始時刻の0〜180分後にしてください。');
    }
  }
  if (key === 'meeting-network-cache' && Number(values.expires_at) < 0) {
    throw new Error('有効期限は0以上のUNIXミリ秒で指定してください。');
  }
}

export function recordConfigUpdateGuard(kind: RecordKind, fields: Record<string, string | number>): { sql: string; args: (number | string)[]; error: string } | undefined {
  if (kind.key === 'mail-campaigns') return { sql: mailDraftOnly, args: [], error: '宛先未確定の下書きだけ変更できます。' };
  if (kind.key === 'meeting-network-cache') return {
    sql: "status = 'ready' AND locked_until = 0 AND expires_at >= ?", args: [Number(fields.expires_at)],
    error: '実行済みの控えの期限を短くする場合だけ変更できます。',
  };
  if (kind.key === 'meeting-venue-automation') return {
    sql: 'enabled = 0 AND venue_id <> ?', args: [DEFAULT_MEETING_VENUE],
    error: '手動運用の会場別設定だけ変更できます。',
  };
  if (kind.key === 'meeting-qr') return {
    sql: "EXISTS (SELECT 1 FROM meeting_events WHERE id=meeting_qr_settings.meeting_id AND state NOT IN ('trashed','deleting'))",
    args: [], error: '利用中の例会の設定だけ変更できます。',
  };
  return undefined;
}

export async function deleteRecordConfig(kind: RecordKind, rowid: number) {
  if (kind.remove === 'meeting-venue') {
    const result = await env.DB.prepare(`DELETE FROM meeting_venues WHERE rowid=? AND id<>?
      AND NOT EXISTS (SELECT 1 FROM meeting_event_venues WHERE venue_id=meeting_venues.id)
      AND NOT EXISTS (SELECT 1 FROM meeting_operators WHERE venue_id=meeting_venues.id)
      AND NOT EXISTS (SELECT 1 FROM meeting_trash WHERE venue_id=meeting_venues.id)
      AND NOT EXISTS (SELECT 1 FROM meeting_venue_automation WHERE venue_id=meeting_venues.id)
      AND NOT EXISTS (SELECT 1 FROM meeting_preparations WHERE instr(source_key, meeting_venues.id || ':')=1)`)
      .bind(rowid, DEFAULT_MEETING_VENUE).run();
    if (!result.meta.changes) throw new Error('既定会場、例会・ゴミ箱・担当者・自動準備を利用している会場は削除できません。');
    return true;
  }
  if (kind.remove === 'meeting-automation') {
    // 物理削除すると既存の初期化で有効に戻るため、停止した行を維持する。
    const result = await env.DB.prepare(`UPDATE meeting_automation_settings
      SET enabled=0,minutes=15,tables=8,connection='',checked_at=0,error=''
      WHERE rowid=? AND id=1 AND NOT EXISTS (SELECT 1 FROM meeting_preparations
        WHERE instr(source_key, ?)=1 AND lock_until>=?)`)
      .bind(rowid, DEFAULT_MEETING_VENUE + ':', Date.now()).run();
    if (!result.meta.changes) throw new Error('自動準備が実行中です。完了してから停止・初期化してください。');
    return true;
  }
  if (kind.remove === 'meeting-venue-automation') {
    const result = await env.DB.prepare('DELETE FROM meeting_venue_automation WHERE rowid=? AND enabled=0 AND venue_id<>?')
      .bind(rowid, DEFAULT_MEETING_VENUE).run();
    if (!result.meta.changes) throw new Error('手動運用の無効な会場別設定だけ削除できます。');
    return true;
  }
  if (kind.remove === 'meeting-network-cache') {
    const result = await env.DB.prepare("DELETE FROM meeting_network_cache WHERE rowid=? AND status<>'processing' AND locked_until=0")
      .bind(rowid).run();
    if (!result.meta.changes) throw new Error('処理中の控えは削除できません。');
    return true;
  }
  if (kind.remove === 'mail-draft') {
    const result = await env.DB.prepare(`DELETE FROM mail_campaigns WHERE rowid=? AND ${mailDraftOnly}`).bind(rowid).run();
    if (!result.meta.changes) throw new Error('宛先未確定の下書きだけ削除できます。');
    return true;
  }
  return false;
}
