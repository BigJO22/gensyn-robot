import { db } from './db';
import type { Evidence } from './submit';

db.exec(`
CREATE TABLE IF NOT EXISTS pending_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  market_id TEXT NOT NULL,
  market_question TEXT NOT NULL,
  watcher TEXT NOT NULL,

  side TEXT NOT NULL,
  evidence_key TEXT NOT NULL,
  note TEXT NOT NULL,
  links_json TEXT NOT NULL,

  verification_class TEXT NOT NULL,
  gate_status TEXT NOT NULL DEFAULT 'awaiting',
  gate_reason TEXT,

  review_status TEXT NOT NULL DEFAULT 'pending',
  review_note TEXT,

  submission_id TEXT,
  submitted_at TEXT,

  UNIQUE(market_id, evidence_key)
);

CREATE INDEX IF NOT EXISTS idx_pending_review
ON pending_evidence(review_status);

CREATE INDEX IF NOT EXISTS idx_pending_created
ON pending_evidence(created_at);
`);

export function saveEvidenceCandidate(
  evidence: Evidence,
  watcher: string,
  verificationClass: string
): number {
  const result = db.prepare(`
    INSERT OR IGNORE INTO pending_evidence (
      market_id,
      market_question,
      watcher,
      side,
      evidence_key,
      note,
      links_json,
      verification_class
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    evidence.market,
    evidence.question,
    watcher,
    evidence.side,
    evidence.key,
    evidence.note,
    JSON.stringify(evidence.links),
    verificationClass
  );

  const row = db.prepare(`
    SELECT id FROM pending_evidence
    WHERE market_id = ? AND evidence_key = ?
  `).get(evidence.market, evidence.key) as { id: number };

  return row.id;
}

export function updateEvidenceGate(
  id: number,
  passed: boolean,
  reason: string
): void {
  db.prepare(`
    UPDATE pending_evidence
    SET gate_status = ?,
        gate_reason = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    passed ? 'passed' : 'blocked',
    reason,
    id
  );
}

export function getPendingEvidence(limit = 100) {
  return db.prepare(`
    SELECT *
    FROM pending_evidence
    ORDER BY
      CASE review_status
        WHEN 'pending' THEN 0
        WHEN 'approved' THEN 1
        ELSE 2
      END,
      created_at DESC
    LIMIT ?
  `).all(limit);
}

export function reviewEvidence(
  id: number,
  status: 'approved' | 'rejected',
  note = ''
): void {
  const result = db.prepare(`
    UPDATE pending_evidence
    SET review_status = ?,
        review_note = ?,
        updated_at = datetime('now')
    WHERE id = ?
      AND review_status = 'pending'
  `).run(status, note, id);

  if (result.changes === 0) {
    throw new Error(
      'Evidence not found or has already been reviewed.'
    );
  }
}