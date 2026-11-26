import Parser from 'rss-parser';
import { z } from 'zod';
import { askJSON } from './llm';
import type { Market } from './markets';
import type { Evidence } from './submit';

const parser = new Parser({ timeout: 20000, headers: { 'User-Agent': 'Mozilla/5.0 catalyst' } });
const LOC = {
  en: 'hl=en-US&gl=US&ceid=US:en',
  fr: 'hl=fr&gl=FR&ceid=FR:fr',
  de: 'hl=de&gl=DE&ceid=DE:de',
  ko: 'hl=ko&gl=KR&ceid=KR:ko',
  ja: 'hl=ja&gl=JP&ceid=JP:ja',
};
type Lang = keyof typeof LOC;
export type Headline = { title: string; link: string; source: string; date: string };

export async function googleNews(q: string, lang: Lang): Promise<Headline[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&${LOC[lang]}`;
  const feed = await parser.parseURL(url);
  return feed.items.map(i => {
    const t = i.title ?? '';
    const cut = t.lastIndexOf(' - ');
    return {
      title: cut > 0 ? t.slice(0, cut) : t,
      source: cut > 0 ? t.slice(cut + 3) : 'unknown',
      link: i.link ?? '',
      date: i.isoDate ?? '',
    };
  });
}

export type Spec = {
  name: string;
  since: string;
  queries: [string, Lang][];
  must: RegExp[];
  minSources: number;
  event: string;
  officialLink: string;
  key: string;
};

const Verdict = z.object({ confirmed: z.boolean(), reason: z.string() });
const cache = new Map<string, { confirmed: boolean; reason: string }>();

export async function newsEvidence(m: Market, s: Spec): Promise<Evidence | null> {
  const all: Headline[] = [];
  for (const [q, lang] of s.queries) {
    try { all.push(...(await googleNews(q, lang))); }
    catch (err: any) { console.log(`[${s.name}] news error: ${err.message}`); }
  }
  const since = Date.parse(s.since);
  const fresh = all.filter(h => Date.parse(h.date) > since);
  const hits = fresh
    .filter(h => s.must.every(r => r.test(h.title)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const bySource = new Map<string, Headline>();
  for (const h of hits) if (!bySource.has(h.source)) bySource.set(h.source, h);
  const top = [...bySource.values()].slice(0, 8);
  console.log(`[${s.name}] ${all.length} headlines, ${fresh.length} in window, ${hits.length} match, ${bySource.size} sources`);
  if (bySource.size < s.minSources) return null;

  const list = top.map(h => `- [${h.date}] ${h.source}: ${h.title}`).join('\n');
  let v = cache.get(list);
  if (!v) {
    const prompt = `You are a strict fact checker for a prediction market.
Market question: ${m.question}
Event that must have ALREADY happened: ${s.event}
It must have happened after ${s.since}.
News headlines (date UTC, source, title):
${list}

Answer confirmed=true ONLY if several of these headlines clearly report that the event has actually happened (past tense, done).
If they only say it is expected, planned, threatened, scheduled, possible, delayed, rejected, or about a different bill, answer confirmed=false.
Reply with JSON only: {"confirmed": true or false, "reason": "one short sentence"}`;
    try { v = await askJSON(prompt, Verdict); cache.set(list, v); }
    catch (err: any) { console.log(`[${s.name}] AI check failed, will retry next cycle: ${err.message}`); return null; }
  }
  console.log(`[${s.name}] AI: ${v.confirmed ? 'CONFIRMED' : 'not confirmed'} - ${v.reason}`);
  if (!v.confirmed) return null;

  const note = `${s.event}. This has now happened, according to ${top.length} independent news reports published after ${s.since}:
${top.slice(0, 5).map(h => `- ${h.source} (${h.date}): "${h.title}"`).join('\n')}

This meets the "Yes" condition in the resolution criteria. Official record: ${s.officialLink}`;

  return {
    market: m.address,
    question: m.question,
    side: 'yes',
    key: s.key,
    note,
    links: [s.officialLink, top[0].link, top[1]?.link].filter(Boolean) as string[],
  };
}