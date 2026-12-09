import { db } from './db';

export type ActivityEvent = {
  event_type: string;
  market_id?: string;
  watcher?: string;
  status?: string;
  side?: 'yes' | 'no';
  message?: string;
  details?: Record<string, unknown>;
};

export function recordActivity(event: ActivityEvent): void {
  db.prepare(`
    INSERT INTO activity (
      event_type,
      market_id,
      watcher,
      status,
      side,
      message,
      details_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    event.event_type,
    event.market_id ?? null,
    event.watcher ?? null,
    event.status ?? null,
    event.side ?? null,
    event.message ?? null,
    event.details ? JSON.stringify(event.details) : null
  );
}

export function getRecentActivity(limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  return db.prepare(`
    SELECT *
    FROM activity
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);
}