import type { Market } from '../markets';
import type { Evidence } from '../submit';

type BunRelease = {
  tag_name: string;
  name: string | null;
  html_url: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
};

const parse = (v: string): number[] =>
  v.replace(/^bun-v|^v/, '').split('.').map(Number);

const cmp = (a: number[], b: number[]): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export async function bunEvidence(m: Market): Promise<Evidence | null> {
  const tm = m.question.match(/bun-v(\d+\.\d+\.\d+)/);
  if (!tm) return null;

  const target = parse(tm[1]);

  const after = (
    m.resolutionCriteria.match(/strictly after (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/)
    ?? []
  )[1];

  const before = (
    m.resolutionCriteria.match(/at or before (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/)
    ?? []
  )[1];

  const validDate = (value: string): boolean =>
    Number.isFinite(Date.parse(value));

  if (after && !validDate(after)) {
    throw new Error('Invalid release window start date');
  }

  if (before && !validDate(before)) {
    throw new Error('Invalid release window end date');
  }

  if (after && before && Date.parse(after) >= Date.parse(before)) {
    throw new Error('Invalid release date window');
  }

  const api =
    'https://api.github.com/repos/oven-sh/bun/releases?per_page=100';

  const res = await fetch(api, {
    headers: {
      'user-agent': 'catalyst-evidence-agent',
      accept: 'application/vnd.github+json',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`GitHub API returned HTTP ${res.status}`);
  }

  const data: unknown = await res.json();

  if (!Array.isArray(data)) {
    throw new Error('Unexpected GitHub releases response');
  }

  const releases = data as BunRelease[];

  const hit = releases
    .filter(r =>
      r &&
      typeof r.tag_name === 'string' &&
      typeof r.html_url === 'string' &&
      typeof r.published_at === 'string' &&
      r.draft === false &&
      r.prerelease === false &&
      /^bun-v\d+\.\d+\.\d+$/.test(r.tag_name) &&
      validDate(r.published_at) &&
      /^https:\/\/github\.com\/oven-sh\/bun\/releases\/tag\//.test(r.html_url)
    )
    .filter(r => cmp(parse(r.tag_name), target) >= 0)
    .filter(r =>
      (!after || Date.parse(r.published_at) > Date.parse(after)) &&
      (!before || Date.parse(r.published_at) <= Date.parse(before))
    )
    .sort(
      (a, b) =>
        Date.parse(a.published_at) - Date.parse(b.published_at),
    )[0];

  if (!hit) return null;

  const now = new Date().toISOString();

  return {
    market: m.address,
    question: m.question,
    side: 'yes',
    key: `listed:${hit.tag_name}`,
    note:
      `As of ${now.slice(0, 16).replace('T', ' ')} UTC, ` +
      `the GitHub releases API for oven-sh/bun shows a published release ` +
      `tagged ${hit.tag_name} ("${hit.name ?? hit.tag_name}"), ` +
      `published at ${hit.published_at}. It is not a draft or pre-release. ` +
      `The market asks for bun-v${tm[1]} or later within its specified window. ` +
      `This release meets the extracted date and version conditions.`,
    links: [hit.html_url],
  };
}