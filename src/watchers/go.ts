
import type { Market } from '../markets';
import type { Evidence } from '../submit';

export async function goEvidence(m: Market): Promise<Evidence | null> {
  const tm = m.question.match(/Go (\d+\.\d+\.\d+)/);
  if (!tm) return null;

  const targetVersion = tm[1];
  const src = 'https://go.dev/doc/devel/release';

  const deadlineMatch = (
    m.question + ' ' + m.resolutionCriteria
  ).match(/(?:by|on or before) (\d{4}-\d{2}-\d{2})/i);

  const deadline = deadlineMatch?.[1];

  const res = await fetch(src, {
    headers: { 'user-agent': 'catalyst-evidence-agent' },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`go.dev returned HTTP ${res.status}`);
  }

  const contentType = res.headers.get('content-type') ?? '';

  if (!contentType.includes('text/html')) {
    throw new Error(`Unexpected Go page content type: ${contentType}`);
  }

  const html = await res.text();

  if (!html.trim()) {
    throw new Error('Go release history page is empty');
  }

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

  const escapedVersion = targetVersion.replace(/\./g, '\\.');

  const re = new RegExp(
    `go${escapedVersion}\\s*\\(released\\s+(\\d{4}-\\d{2}-\\d{2})\\)`,
    'i',
  );

  const hit = text.match(re);

  if (!hit) return null;

  const releaseDate = hit[1];
  const parsedReleaseDate = Date.parse(`${releaseDate}T00:00:00Z`);

  if (!Number.isFinite(parsedReleaseDate)) {
    throw new Error('Invalid Go release date');
  }

  if (deadline && !Number.isFinite(Date.parse(`${deadline}T00:00:00Z`))) {
    throw new Error('Invalid market deadline');
  }

  const yes = !deadline || releaseDate <= deadline;

  const now = new Date().toISOString();

  return {
    market: m.address,
    question: m.question,
    side: yes ? 'yes' : 'no',
    key: `listed:go${targetVersion}`,
    note:
      `As of ${now.slice(0, 16).replace('T', ' ')} UTC, ` +
      `the official Go release history page lists ` +
      `"go${targetVersion} (released ${releaseDate})". ` +
      `The market asks whether Go ${targetVersion} is listed` +
      `${deadline ? ` with a release date on or before ${deadline}` : ''}. ` +
      `The recorded release date ${yes ? 'meets' : 'does not meet'} the deadline condition.`,
    links: [src],
  };
}