import { getRecentResearch } from './researchStore';
import { getPendingEvidence } from './evidenceQueue';
import 'dotenv/config';
import { createServer } from 'node:http';
import { db } from './db';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || process.env.DASHBOARD_PORT || 3001);
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

const WATCHERS = [
  'Node.js',
  'Bun',
  'Go',
  'Wikipedia',
  'IETF',
  'Chess',
  'Korea',
  'Bundestag',
  'France',
  'Japan',
];

function sendJson(res: any, status: number, data: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  res.end(JSON.stringify(data));
}

function getCount(sql: string): number {
  const result = db.prepare(sql).get() as { total: number };
  return result.total;
}

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);

    if (req.method !== 'GET') {
      return sendJson(res, 405, {
        error: 'Method not allowed',
      });
    }

    // Dashboard homepage
    if (url.pathname === '/') {
      const filePath = path.join(PUBLIC_DIR, 'index.html');

      if (!fs.existsSync(filePath)) {
        return sendJson(res, 404, {
          error: 'Dashboard file not found',
        });
      }

      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });

      return res.end(fs.readFileSync(filePath));
    }

    // Agent status
    if (url.pathname === '/api/status') {
      const latestScan = db.prepare(`
        SELECT created_at, status, message
        FROM activity
        WHERE event_type = 'market_scan'
        ORDER BY id DESC
        LIMIT 1
      `).get() as any;

      const scanTime = latestScan?.created_at
        ? new Date(
            `${latestScan.created_at.replace(' ', 'T')}Z`
          ).getTime()
        : null;

      const ageMinutes = scanTime
        ? Math.floor((Date.now() - scanTime) / 60000)
        : null;

      return sendJson(res, 200, {
        api: 'online',
        agentStatus:
          ageMinutes === null
            ? 'unknown'
            : ageMinutes <= 15
              ? 'recent activity'
              : 'stale',
        lastScan: latestScan || null,
        minutesSinceLastScan: ageMinutes,
      });
    }

    // Markets
    if (url.pathname === '/api/markets') {
      const limit = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('limit')) || 100)
      );

      const markets = db.prepare(`
        SELECT
          id,
          question,
          rules,
          deadline,
          status,
          outcomes_json,
          first_seen,
          mapped
        FROM markets
        ORDER BY deadline ASC
        LIMIT ?
      `).all(limit);

      return sendJson(res, 200, {
        count: markets.length,
        markets,
      });
    }

    // Research history
    if (url.pathname === '/api/research') {
      const limit = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('limit')) || 50)
      );

      const research = getRecentResearch(limit);

      return sendJson(res, 200, {
        count: research.length,
        research,
      });
    }

    // Pending evidence queue (read-only)
    if (url.pathname === '/api/pending-evidence') {
      const limit = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('limit')) || 100)
      );

      const evidence = getPendingEvidence(limit);

      return sendJson(res, 200, {
        count: evidence.length,
        evidence,
      });
    }

    // Watcher status
    if (url.pathname === '/api/watchers') {
      const latest = db.prepare(`
        SELECT a.*
        FROM activity a
        INNER JOIN (
          SELECT watcher, MAX(id) AS latest_id
          FROM activity
          WHERE watcher IS NOT NULL
          GROUP BY watcher
        ) recent ON recent.latest_id = a.id
      `).all() as any[];

      const latestByName = new Map(
        latest.map(item => [item.watcher, item])
      );

      const watchers = WATCHERS.map(name => {
        const record = latestByName.get(name);

        return {
          name,
          status: record?.status || 'unknown',
          lastActivity: record?.created_at || null,
          lastEvent: record?.event_type || null,
          message: record?.message || null,
        };
      });

      return sendJson(res, 200, {
        count: watchers.length,
        watchers,
      });
    }

    // Activity
    if (url.pathname === '/api/activity') {
      const limit = Math.min(
        200,
        Math.max(1, Number(url.searchParams.get('limit')) || 50)
      );

      const activity = db.prepare(`
        SELECT *
        FROM activity
        ORDER BY id DESC
        LIMIT ?
      `).all(limit);

      return sendJson(res, 200, {
        count: activity.length,
        activity,
      });
    }

    // Submission history
    if (url.pathname === '/api/submissions') {
      const submissions = db.prepare(`
        SELECT *
        FROM activity
        WHERE event_type = 'submission'
        ORDER BY id DESC
        LIMIT 100
      `).all();

      return sendJson(res, 200, {
        count: submissions.length,
        submissions,
      });
    }

    // Statistics
    if (url.pathname === '/api/stats') {
      const stats = {
        totalMarkets: getCount(
          'SELECT COUNT(*) AS total FROM markets'
        ),

        openMarkets: getCount(
          "SELECT COUNT(*) AS total FROM markets WHERE status = 'open'"
        ),

        totalActivity: getCount(
          'SELECT COUNT(*) AS total FROM activity'
        ),

        totalSubmissions: getCount(
          "SELECT COUNT(*) AS total FROM activity WHERE event_type = 'submission'"
        ),

        dryRuns: getCount(
          "SELECT COUNT(*) AS total FROM activity WHERE event_type = 'submission' AND status = 'dry_run'"
        ),

        acceptedEvidence: getCount(
          "SELECT COUNT(*) AS total FROM activity WHERE event_type = 'evidence_accepted'"
        ),

        rejectedEvidence: getCount(
          "SELECT COUNT(*) AS total FROM activity WHERE event_type = 'evidence_rejected'"
        ),
      };

      return sendJson(res, 200, stats);
    }

    return sendJson(res, 404, {
      error: 'Endpoint not found',
    });

  } catch (error) {
    console.error('Dashboard API error:', error);

    return sendJson(res, 500, {
      error: 'Internal server error',
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Catalyst Dashboard running at http://127.0.0.1:${PORT}`
  );
});