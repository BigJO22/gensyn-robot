import fs from 'node:fs';
import type { Market } from '../markets';
import type { Evidence } from '../submit';

const SRC = 'https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json';
const FILE = 'data/wiki.jsonl';

async function snapshot(): Promise<number> {
  const r = await fetch(SRC, { headers: { 'user-agent': 'catalyst-evidence-agent' } });
  const d: any = await r.json();
  const n = Number(d.query.statistics.articles);
  fs.mkdirSync('data', { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify({ t: new Date().toISOString(), n }) + '\n');
  return n;
}

export async function wikiEvidence(m: Market): Promise<Evidence | null> {
  const n = await snapshot();
  const snaps = fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const first = snaps[0];
  const hours = (Date.now() - Date.parse(first.t)) / 36e5;
  if (hours < 24) return null; // need 24h of measurements first

  const thr = Number((m.question.match(/([\d,]{7,})/) ?? [])[1]?.replace(/,/g, ''));
  const tm = m.question.match(/at (\d{1,2}:\d{2}) UTC on (\w+ \d{1,2}, \d{4})/);
  if (!thr || !tm) return null;
  const at = Date.parse(`${tm[2]} ${tm[1]} UTC`);

  const perDay = (n - first.n) / (hours / 24);
  const daysLeft = (at - Date.now()) / 864e5;
  const projected = Math.round(n + perDay * daysLeft);
  const margin = projected - thr;
  if (Math.abs(margin) < Math.max(500, 0.3 * Math.abs(perDay * daysLeft))) return null; // too close to call

  const fmt = (x: number) => x.toLocaleString('en-US');
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return {
    market: m.address, question: m.question, side: margin > 0 ? 'yes' : 'no',
    key: `wiki:${now.slice(0, 10)}`,
    note: `Repeated readings of the official English Wikipedia siteinfo API (${SRC}) show the article count at ` +
      `${fmt(first.n)} on ${first.t.slice(0, 16).replace('T', ' ')} UTC and ${fmt(n)} on ${now} UTC: a net gain of ` +
      `${fmt(n - first.n)} in ${hours.toFixed(1)} hours (${fmt(Math.round(perDay))} per day). The threshold is ` +
      `${fmt(thr)} at ${tm[1]} UTC on ${tm[2]}, ${daysLeft.toFixed(1)} days away, which needs ` +
      `${fmt(Math.round((thr - n) / daysLeft))} per day. At the measured rate the count would be about ` +
      `${fmt(projected)}, ${fmt(Math.abs(margin))} ${margin > 0 ? 'above' : 'below'} the threshold.`,
    links: [SRC],
  };
}