import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

fs.mkdirSync('data/evidence', { recursive: true });

export const db = new DatabaseSync('data/catalyst.db');

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  event_type TEXT NOT NULL,
  market_id TEXT,
  watcher TEXT,
  status TEXT,
  side TEXT,
  message TEXT,
  details_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_activity_market ON activity(market_id);
CREATE INDEX IF NOT EXISTS idx_activity_type ON activity(event_type);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);

CREATE TABLE IF NOT EXISTS markets (
  id TEXT PRIMARY KEY,
  question TEXT,
  rules TEXT,
  deadline TEXT,
  status TEXT,
  outcomes_json TEXT,
  raw_json TEXT,
  first_seen TEXT DEFAULT (datetime('now')),
  mapped INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS plans (
  market_id TEXT PRIMARY KEY,
  plan_json TEXT,
  valid INTEGER,
  note TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id TEXT,
  value TEXT,
  raw TEXT,
  published_at TEXT,
  at TEXT
);

CREATE TABLE IF NOT EXISTS research_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  market_id TEXT NOT NULL,
  market_question TEXT NOT NULL,
  status TEXT NOT NULL,
  side TEXT,
  fact TEXT,
  fact_date TEXT,
  source_url TEXT,
  source_quote TEXT,
  new_probability_yes REAL,
  why_not_priced TEXT,
  verification_ok INTEGER,
  verification_reason TEXT,
  verification_final_url TEXT,
  match_ratio REAL,
  queries_json TEXT,
  search_result_count INTEGER DEFAULT 0,
  reason TEXT,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS research_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  research_run_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  title TEXT,
  url TEXT NOT NULL,
  published_date TEXT,
  snippet TEXT,
  retrieved INTEGER NOT NULL DEFAULT 0,
  final_url TEXT,
  http_status INTEGER,
  content_type TEXT,
  text_length INTEGER DEFAULT 0,
  read_reason TEXT,
  selected INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (research_run_id)
    REFERENCES research_runs(id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_research_market ON research_runs(market_id);
CREATE INDEX IF NOT EXISTS idx_research_status ON research_runs(status);
CREATE INDEX IF NOT EXISTS idx_research_created ON research_runs(created_at);
CREATE INDEX IF NOT EXISTS idx_research_sources_run ON research_sources(research_run_id);
`);

// Safely migrate existing research databases.
const researchColumns = db.prepare(
  'PRAGMA table_info(research_runs)',
).all() as { name: string }[];

const existingResearchColumns = new Set(
  researchColumns.map(column => column.name),
);

const migrations: [string, string][] = [
  ['verification_final_url', 'TEXT'],
  ['queries_json', 'TEXT'],
  ['search_result_count', 'INTEGER DEFAULT 0'],
  ['reason', 'TEXT'],
];

for (const [column, definition] of migrations) {
  if (!existingResearchColumns.has(column)) {
    db.exec(
      `ALTER TABLE research_runs ADD COLUMN ${column} ${definition}`,
    );
  }
}