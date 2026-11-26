import type { Market } from '../markets';
import type { Evidence } from '../submit';

export async function ietfEvidence(m: Market): Promise<Evidence | null> {
  const dm = m.question.match(/(draft-[a-z0-9-]+)/);
  if (!dm) return null;
  const doc = dm[1];
  const after = (m.resolutionCriteria.match(/strictly after (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/) ?? [])[1];

  const api = `https://datatracker.ietf.org/api/v1/doc/ballotpositiondocevent/?doc__name=${doc}&limit=100&format=json`;
  const res = await fetch(api, { headers: { 'user-agent': 'catalyst-evidence-agent' } });
  if (!res.ok) throw new Error(`datatracker ${res.status}`);
  const data: any = await res.json();

  const toUtc = (t: string) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : t + 'Z');
  const discuss = (data.objects ?? [])
    .filter((o: any) => String(o.pos ?? '').includes('/discuss/'))
    .filter((o: any) => !after || toUtc(o.time) > Date.parse(after))
    .sort((a: any, b: any) => toUtc(a.time) - toUtc(b.time))[0];
  if (!discuss) return null;

  let who = 'an IESG member';
  try {
    const p: any = await (await fetch(`https://datatracker.ietf.org${discuss.balloter}?format=json`)).json();
    if (p?.name) who = p.name;
  } catch {}

  const page = `https://datatracker.ietf.org/doc/${doc}/ballot/`;
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return {
    market: m.address, question: m.question, side: 'yes', key: `discuss:${discuss.id}`,
    note: `As of ${now} UTC, the IETF Datatracker records a DISCUSS ballot position by ${who} on ${doc}, ` +
      `entered at ${discuss.time}. The market asks whether any IESG member records a DISCUSS on this draft; ` +
      `this ballot entry meets that condition.`,
    links: [page],
  };
}