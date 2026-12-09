import fs from 'node:fs';
import type { Market } from '../markets';
import type { Evidence } from '../submit';

const SRC =
  'https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json';

const FILE = 'data/wiki.jsonl';

type Snapshot = {
  t: string;
  n: number;
};

function validSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.t === 'string' &&
    Number.isFinite(Date.parse(item.t)) &&
    typeof item.n === 'number' &&
    Number.isSafeInteger(item.n) &&
    item.n > 0
  );
}

async function snapshot(): Promise<Snapshot> {
  const response = await fetch(SRC, {
    headers: {
      'user-agent': 'catalyst-evidence-agent',
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(`Wikipedia API returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('json')) {
    throw new Error('Wikipedia API did not return JSON');
  }

  const data: unknown = await response.json();

  if (!data || typeof data !== 'object') {
    throw new Error('Invalid Wikipedia API response');
  }

  const query = (data as any).query;
  const statistics = query?.statistics;
  const count = Number(statistics?.articles);

  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new Error('Invalid Wikipedia article count');
  }

  const reading: Snapshot = {
    t: new Date().toISOString(),
    n: count,
  };

  fs.mkdirSync('data', { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify(reading) + '\n');

  return reading;
}

function readSnapshots(): Snapshot[] {
  if (!fs.existsSync(FILE)) return [];

  return fs
    .readFileSync(FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try {
        const parsed: unknown = JSON.parse(line);
        return validSnapshot(parsed) ? [parsed] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
}

export async function wikiEvidence(
  m: Market
): Promise<Evidence | null> {
  const current = await snapshot();
  const now = Date.now();

  const snapshots = readSnapshots().filter(
    (item) => Date.parse(item.t) <= now
  );

  const baseline = snapshots.find(
    (item) => now - Date.parse(item.t) >= 24 * 60 * 60 * 1000 &&
      now - Date.parse(item.t) <= 7 * 24 * 60 * 60 * 1000
  );

  if (!baseline) {
    console.log(
      '👀 Wikipedia: need a historical reading between 24 hours and 7 days old'
    );
    return null;
  }

  const thresholdMatch = m.question.match(/([\d,]{7,})/);

  const timeMatch = m.question.match(
    /at (\d{1,2}:\d{2}) UTC on ([A-Za-z]+ \d{1,2}, \d{4})/i
  );

  if (!thresholdMatch || !timeMatch) return null;

  const threshold = Number(thresholdMatch[1].replace(/,/g, ''));

  if (!Number.isSafeInteger(threshold) || threshold <= 0) {
    return null;
  }

  const targetTime = Date.parse(
    `${timeMatch[2]} ${timeMatch[1]} UTC`
  );

  if (!Number.isFinite(targetTime) || targetTime <= now) {
    console.log('👀 Wikipedia: target time has passed or is invalid');
    return null;
  }

  const elapsedHours =
    (now - Date.parse(baseline.t)) / (60 * 60 * 1000);

  const elapsedDays = elapsedHours / 24;

  if (elapsedDays <= 0) return null;

  const dailyRate = (current.n - baseline.n) / elapsedDays;

  if (!Number.isFinite(dailyRate)) return null;

  const daysLeft = (targetTime - now) / 86400000;

  const projected = Math.round(
    current.n + dailyRate * daysLeft
  );

  const margin = projected - threshold;

  const uncertainty = Math.max(
    500,
    Math.abs(dailyRate * daysLeft) * 0.3
  );

  if (Math.abs(margin) < uncertainty) {
    console.log('👀 Wikipedia: projection is too close to the threshold');
    return null;
  }

  const fmt = (value: number) =>
    Math.round(value).toLocaleString('en-US');

  const nowText = current.t.slice(0, 16).replace('T', ' ');
  const baselineText = baseline.t.slice(0, 16).replace('T', ' ');

  return {
    market: m.address,
    question: m.question,
    side: margin > 0 ? 'yes' : 'no',
    key: `wiki:${baseline.t}:${current.t}`,

    note:
      `PROJECTION, NOT A CONFIRMED OUTCOME. The official English ` +
      `Wikipedia siteinfo API (${SRC}) recorded ${fmt(baseline.n)} ` +
      `articles at ${baselineText} UTC and ${fmt(current.n)} ` +
      `articles at ${nowText} UTC. This is a net change of ` +
      `${fmt(current.n - baseline.n)} over ${elapsedHours.toFixed(1)} ` +
      `hours, equivalent to approximately ${fmt(dailyRate)} articles ` +
      `per day. The market threshold is ${fmt(threshold)} at ` +
      `${timeMatch[1]} UTC on ${timeMatch[2]}. There are ` +
      `${daysLeft.toFixed(2)} days remaining. Extending the measured ` +
      `rate linearly gives an estimated count of ${fmt(projected)}, ` +
      `${fmt(Math.abs(margin))} ${margin > 0 ? 'above' : 'below'} ` +
      `the threshold. This estimate assumes the recent growth rate ` +
      `continues and does not establish the final article count.`,

    links: [SRC],
  };
}