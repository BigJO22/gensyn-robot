import type { Market } from '../markets';
import type { Evidence } from '../submit';

export async function goEvidence(m: Market): Promise<Evidence | null> {
  const tm = m.question.match(/Go (\d+\.\d+\.\d+)/);
  if (!tm) return null;
  const src = 'https://go.dev/doc/devel/release';
  const res = await fetch(src, { headers: { 'user-agent': 'catalyst-evidence-agent' } });
  if (!res.ok) throw new Error(`go.dev ${res.status}`);
  const text = (await res.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const re = new RegExp(`go${tm[1].replace(/\./g, '\\.')}\\s*\\(released (\\d{4}-\\d{2}-\\d{2})\\)`);
  const hit = text.match(re);
  if (!hit) return null;

  const deadline = (m.question.match(/by (\d{4}-\d{2}-\d{2})/) ?? [])[1];
  const nowIso = new Date().toISOString();
  const yes = !deadline || nowIso.slice(0, 10) <= deadline;
  return {
    market: m.address, question: m.question, side: yes ? 'yes' : 'no', key: `listed:go${tm[1]}`,
    note: `As of ${nowIso.slice(0, 16).replace('T', ' ')} UTC, the official Go release history page ${src} ` +
      `lists "go${tm[1]} (released ${hit[1]})". The market asks whether Go ${tm[1]} is listed there with a release date` +
      `${deadline ? ` by ${deadline}` : ''}; it is now listed.`,
    links: [src],
  };
}