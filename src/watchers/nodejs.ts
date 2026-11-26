import type { Market } from '../markets';
import type { Evidence } from '../submit';

const parse = (v: string) => v.replace(/^v/, '').split('.').map(Number);
const cmp = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

export async function nodejsEvidence(m: Market): Promise<Evidence | null> {
  const tm = m.question.match(/v(\d+\.\d+\.\d+)/);
  if (!tm) return null;
  const target = parse(tm[1]);
  const dm = (m.question + ' ' + m.resolutionCriteria).match(/on or before "?(\d{4}-\d{2}-\d{2})/);
  const deadline = dm ? dm[1] : m.closesAt.slice(0, 10);

  const src = 'https://nodejs.org/dist/index.json';
  const list: any[] = await (await fetch(src)).json();
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');

  // Already listed? (v26.14.0+ or any later major)
    const windowStart = (m.resolutionCriteria.match(/strictly after (\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? '2000-01-01';
  const hit = list
    .filter(r => !r.version.includes('-'))                      // ignore alpha/beta/test versions
    .filter(r => cmp(parse(r.version), target) >= 0 && r.date >= windowStart)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (hit) {
    const yes = hit.date <= deadline;
    return {
      market: m.address, question: m.question, side: yes ? 'yes' : 'no', key: `listed:${hit.version}`,
      note: `As of ${now} UTC, ${src} lists Node.js ${hit.version} with release date ${hit.date}. ` +
        `The market requires v${tm[1]} or later dated on or before ${deadline}; this entry ${yes ? 'meets' : 'does not meet'} that date condition.`,
      links: [src],
    };
  }

  // Not listed yet: report the facts honestly
    const major = list.filter(r => !r.version.includes('-') && parse(r.version)[0] === target[0]).sort((a, b) => a.date.localeCompare(b.date));
  if (major.length < 3) return null;
  const latest = major[major.length - 1];
  const minors = major.filter(r => parse(r.version)[2] === 0).slice(-5);
  const gaps = minors.slice(1).map((r, i) => days(minors[i].date, r.date));
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const maxGap = Math.max(...gaps);
  const lastMinor = minors[minors.length - 1];
  const sinceLast = Math.round(days(lastMinor.date, today));
  const left = Math.round(days(today, deadline));
  const firstLts = major.find(r => r.lts);
  const ltsText = firstLts
    ? `Node.js ${target[0]}.x entered LTS ("${firstLts.lts}") with ${firstLts.version} on ${firstLts.date}; LTS lines usually ship semver-minor releases less often than Current lines. `
    : `The feed does not mark ${target[0]}.x as LTS. `;
  // YES only if the time still available is longer than the longest recent gap
  const yes = sinceLast + left > maxGap * 1.5;

  return {
    market: m.address, question: m.question, side: yes ? 'yes' : 'no', key: `status:${latest.version}`,
    note: `As of ${now} UTC, ${src} lists ${latest.version} (dated ${latest.date}) as the newest Node.js ${target[0]}.x entry; ` +
      `v${tm[1]} is not listed yet. The last ${target[0]}.x minor release was ${lastMinor.version} on ${lastMinor.date}, ` +
      `${sinceLast} days ago. The previous ${gaps.length} gaps between ${target[0]}.x minor releases were ` +
      `${gaps.map(g => g.toFixed(0)).join(', ')} days (average ${avg.toFixed(1)}, longest ${maxGap.toFixed(0)}), ` +
      `so the next minor is already ${Math.max(0, Math.round(sinceLast - avg))} days later than the recent average. ${ltsText}` +
      `${left} days remain until the ${deadline} deadline.`,
    links: [src],
  };
}