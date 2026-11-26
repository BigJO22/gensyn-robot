import type { Market } from '../markets';
import type { Evidence } from '../submit';

const parse = (v: string) => v.replace(/^bun-v|^v/, '').split('.').map(Number);
const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export async function bunEvidence(m: Market): Promise<Evidence | null> {
  const tm = m.question.match(/bun-v(\d+\.\d+\.\d+)/);
  if (!tm) return null;
  const target = parse(tm[1]);
  const after = (m.resolutionCriteria.match(/strictly after (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/) ?? [])[1];
  const before = (m.resolutionCriteria.match(/at or before (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/) ?? [])[1];

  const res = await fetch('https://api.github.com/repos/oven-sh/bun/releases?per_page=30',
    { headers: { 'user-agent': 'catalyst-evidence-agent', accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const rel: any[] = await res.json();

  const hit = rel
    .filter(r => !r.draft && !r.prerelease && /^bun-v\d+\.\d+\.\d+$/.test(r.tag_name))
    .filter(r => cmp(parse(r.tag_name), target) >= 0)
    .filter(r => (!after || Date.parse(r.published_at) > Date.parse(after)) &&
                 (!before || Date.parse(r.published_at) <= Date.parse(before)))
    .sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at))[0];
  if (!hit) return null;

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return {
    market: m.address, question: m.question, side: 'yes', key: `listed:${hit.tag_name}`,
    note: `As of ${now} UTC, the GitHub releases API for oven-sh/bun shows a published release tagged ` +
      `${hit.tag_name} ("${hit.name}"), published at ${hit.published_at}; it is not a draft or pre-release. ` +
      `The market asks for a release tagged bun-v${tm[1]} or later within its window; this release meets that condition.`,
    links: [hit.html_url],
  };
}