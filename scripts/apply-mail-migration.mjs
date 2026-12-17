#!/usr/bin/env node
/**
 * db/migrations/0009_mail_campaigns.sql を冪等に適用する。
 * 既定は手元のD1。本番は確認用の環境変数があるときだけ。
 *
 *   node scripts/apply-mail-migration.mjs --local
 *   MAIL_MIGRATION_CONFIRM=production node scripts/apply-mail-migration.mjs --remote
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const remote = process.argv.includes('--remote');
if (remote && process.env.MAIL_MIGRATION_CONFIRM !== 'production') {
  console.error('本番D1には適用しません。承認後に MAIL_MIGRATION_CONFIRM=production を付けて --remote を指定してください。');
  process.exit(1);
}
const target = remote ? '--remote' : '--local';
const source = readFileSync(new URL('../db/migrations/0009_mail_campaigns.sql', import.meta.url), 'utf8');
const marker = source.indexOf('-- @column mail_on_newsletter');
if (marker < 0) throw new Error('列の印がマイグレーションにありません。');
const tablesSql = source.slice(0, marker);
const columnSql = source.slice(marker).split('\n').filter((line) => line.trim() && !line.trim().startsWith('--')).join('\n');

function wrangler(args) {
  return execFileSync('npx', ['--no-install', 'wrangler', ...args], { encoding: 'utf8' });
}

function d1Command(command) {
  const stdout = wrangler(['d1', 'execute', 'tasuki', target, '--json', '--command', command]);
  const jsonStart = stdout.indexOf('[');
  return JSON.parse(jsonStart >= 0 ? stdout.slice(jsonStart) : stdout);
}

function d1File(sql) {
  const directory = mkdtempSync(join(tmpdir(), 'tasuki-mail-migration-'));
  const file = join(directory, 'apply.sql');
  writeFileSync(file, sql);
  try {
    wrangler(['d1', 'execute', 'tasuki', target, '--file', file]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const columns = d1Command("SELECT name FROM pragma_table_info('members')");
const names = new Set((columns[0]?.results ?? []).map((row) => row.name));
d1File(tablesSql);
if (names.has('mail_on_newsletter')) {
  console.log('mail_on_newsletter は既にあるため、列の追加は飛ばしました。');
} else {
  d1File(columnSql);
  console.log('mail_on_newsletter を追加しました。');
}
console.log(remote ? '本番D1へ適用しました。' : '手元のD1へ適用しました。');
