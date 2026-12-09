import { db } from './db';
import type { Market } from './markets';

export function saveMarkets(markets: Market[]): void {
  const insert = db.prepare(`
    INSERT INTO markets (
      id,
      question,
      rules,
      deadline,
      status,
      outcomes_json,
      raw_json,
      mapped
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)

    ON CONFLICT(id) DO UPDATE SET
      question = excluded.question,
      rules = excluded.rules,
      deadline = excluded.deadline,
      status = excluded.status,
      outcomes_json = excluded.outcomes_json,
      raw_json = excluded.raw_json
  `);

  db.exec('BEGIN IMMEDIATE');

  try {
    for (const market of markets) {
      insert.run(
        market.address,
        market.question,
        market.resolutionCriteria,
        market.closesAt,
        market.status,
        JSON.stringify(market.odds),
        JSON.stringify(market)
      );
    }

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function getStoredMarkets(limit = 100) {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));

  return db.prepare(`
    SELECT *
    FROM markets
    ORDER BY deadline ASC
    LIMIT ?
  `).all(safeLimit);
}