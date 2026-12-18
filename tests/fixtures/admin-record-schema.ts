import { env } from 'cloudflare:workers';
import { ensureDatabase } from '../../db/data';
import { ensureMeetings } from '../../db/meetings';

/** Local fixtures only. Never imported by application routes. */
export async function seedAdminRecordSchema() {
  await ensureDatabase();
  await ensureMeetings();
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_registration_codes (
      email TEXT PRIMARY KEY, event_id TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
      requested_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, draft_id TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_signup_drafts(
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL, roster_id TEXT NOT NULL, profile TEXT NOT NULL,
      walk_in INTEGER NOT NULL, expires_at TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_analysis_archives(
      event_id TEXT NOT NULL, started_at INTEGER NOT NULL, answer_id TEXT NOT NULL, candidates TEXT NOT NULL,
      PRIMARY KEY(event_id, started_at, answer_id))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_automation_settings(
      id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 1, minutes INTEGER NOT NULL DEFAULT 15,
      tables INTEGER NOT NULL DEFAULT 8, connection TEXT NOT NULL DEFAULT '', checked_at INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_preparations(
      source_key TEXT PRIMARY KEY, schedule TEXT NOT NULL, meeting_id TEXT, tables INTEGER NOT NULL DEFAULT 8,
      status TEXT NOT NULL DEFAULT 'scheduled', error TEXT NOT NULL DEFAULT '', lock_until INTEGER NOT NULL DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_venue_automation(
      venue_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, minutes INTEGER NOT NULL DEFAULT 15,
      tables INTEGER NOT NULL DEFAULT 8, connection TEXT NOT NULL DEFAULT '', checked_at INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '')`),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS meeting_qr_settings(meeting_id TEXT PRIMARY KEY, tables INTEGER NOT NULL)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS meeting_network_cache (
      event_id TEXT NOT NULL, member_id TEXT NOT NULL, fingerprint TEXT NOT NULL, status TEXT NOT NULL,
      matches TEXT NOT NULL DEFAULT '[]', locked_until INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(event_id, member_id))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_owner_mail_test (
      id TEXT PRIMARY KEY, state TEXT NOT NULL CHECK(state IN ('attempting','accepted','rejected','unknown')))`),
  ]);
}
