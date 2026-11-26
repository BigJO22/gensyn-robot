import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

fs.mkdirSync('data/evidence', { recursive: true });
export const db = new DatabaseSync('data/catalyst.db');
db.exec('PRAGMA journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS markets (
  id TEXT PRIMARY KEY,
  question TEXT, rules TEXT, deadline TEXT, status TEXT,
  outcomes_json TEXT, raw_json TEXT,
  first_seen TEXT DEFAULT (datetime('now')),
  mapped INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plans (
  market_id TEXT PRIMARY KEY,
  plan_json TEXT, valid INTEGER, note TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id TEXT, value TEXT, raw TEXT, published_at TEXT, at TEXT
);
`);