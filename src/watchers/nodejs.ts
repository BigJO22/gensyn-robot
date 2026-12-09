import type { Market } from '../markets';
import type { Evidence } from '../submit';

type NodeRelease = {
  version: string;
  date: string;
  lts?: boolean | string;
};

function parseVersion(value: string): number[] | null {
  const match = value.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return match.slice(1).map(Number);
}

function compareVersions(a: number[], b: number[]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

export async function nodejsEvidence(m: Market): Promise<Evidence | null> {
  const versionMatch = m.question.match(/\bv(\d+\.\d+\.\d+)\b/);
  if (!versionMatch) return null;

  const target = parseVersion(versionMatch[1]);
  if (!target) return null;

  const criteria = `${m.question} ${m.resolutionCriteria}`;

  const deadlineMatch = criteria.match(
    /on or before "?(\d{4}-\d{2}-\d{2})/i
  );

  const startMatch = criteria.match(
    /strictly after "?(\d{4}-\d{2}-\d{2})/i
  );

  const deadline = deadlineMatch?.[1] ?? m.closesAt.slice(0, 10);
  const windowStart = startMatch?.[1];

  if (!validDate(deadline)) {
    throw new Error('Invalid Node.js market deadline');
  }

  if (windowStart && !validDate(windowStart)) {
    throw new Error('Invalid Node.js release window start date');
  }

  if (windowStart && windowStart >= deadline) {
    throw new Error('Invalid Node.js release date window');
  }

  const source = 'https://nodejs.org/dist/index.json';

  const response = await fetch(source, {
    headers: {
      'user-agent': 'catalyst-evidence-agent',
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(`Node.js release feed returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('json')) {
    throw new Error('Node.js release feed did not return JSON');
  }

  const data: unknown = await response.json();

  if (!Array.isArray(data)) {
    throw new Error('Unexpected Node.js release feed format');
  }

  const releases = (data as NodeRelease[])
    .filter((release) =>
      release &&
      typeof release.version === 'string' &&
      typeof release.date === 'string' &&
      validDate(release.date)
    )
    .map((release) => ({
      ...release,
      parsedVersion: parseVersion(release.version),
    }))
    .filter((release) => release.parsedVersion !== null)
    .filter((release) => {
      const version = release.parsedVersion!;
      return compareVersions(version, target) >= 0;
    })
    .filter((release) => !windowStart || release.date > windowStart)
    .filter((release) => release.date <= deadline)
    .sort((a, b) => a.date.localeCompare(b.date));

  const hit = releases[0];

  if (!hit) {
    console.log(
      `👀 Node.js: no qualifying official release found by ${deadline}`
    );
    return null;
  }

  const now = new Date().toISOString();

  return {
    market: m.address,
    question: m.question,
    side: 'yes',
    key: `listed:${hit.version}`,
    note:
      `As of ${now}, the official Node.js release feed lists ${hit.version} ` +
      `with a release date of ${hit.date}. The market requires version ` +
      `v${versionMatch[1]} or later, released on or before ${deadline}. ` +
      `This official release meets the version and date conditions. ` +
      `Source: ${source}`,
    links: [source],
  };
}