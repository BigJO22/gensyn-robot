import { z } from 'zod';
import { askJSON } from './llm';
import type { Market } from './markets';
import { bingNews, bingWeb, ddg, pageText, type Hit } from './search';

export const Finding = z.object({
  found: z.boolean(),
  side: z.enum(['yes', 'no']).optional(),
  fact: z.string().optional(),
  factDate: z.string().optional(),
  sourceIndex: z.number().optional(),
  sourceUrl: z.string().optional(),
  sourceQuote: z.string().optional(),
  newProbabilityYes: z.number().min(0).max(1).optional(),
  whyNotPriced: z.string().optional(),
});
export type FindingT = z.infer<typeof Finding>;
const Queries = z.object({ queries: z.array(z.string()).min(1).max(4) });

export async function research(m: Market, avoid: string[] = []): Promise<FindingT> {
  // AI question 1: what to search for
  const { queries } = await askJSON(
`Write 3 short web search queries (max 8 words each) to find the LATEST news or official data
that would help decide this prediction market. Use names, places and dates from the question.
Market: ${m.question}
Rules: ${m.resolutionCriteria.slice(0, 1500)}
Return JSON: {"queries": ["...", "...", "..."]}`, Queries);
  console.log('  search queries:', queries);

  // Free search (no AI used)
  const hits: Hit[] = [];
   for (const q of queries) hits.push(...await bingNews(q), ...await bingWeb(q), ...await ddg(q));
  const seen = new Set<string>();
  const unique = hits.filter(h => h.url.startsWith('http') && !seen.has(h.url) && !!seen.add(h.url)).slice(0, 14);
  console.log(`  ${unique.length} search results, reading pages...`);

  // Read the pages (no AI used)
  const sources: (Hit & { text: string })[] = [];
  for (const h of unique) {
    const text = await pageText(h.url);
    if (text.length > 300) sources.push({ ...h, text });
    if (sources.length >= 6) break;
  }
  console.log(`  read ${sources.length} pages`);
  if (!sources.length) return { found: false };

  // AI question 2: pick the best fact from what we read
  const list = sources.map((s, i) =>
    `[${i}] ${s.title}\nURL: ${s.url}\nDate: ${s.date ?? 'unknown'}\nTEXT: ${s.text}`).join('\n\n');

  const f = await askJSON(
`You are an evidence researcher for a prediction market.
Today (UTC): ${new Date().toISOString()}
Market: ${m.question}
Rules: ${m.resolutionCriteria.slice(0, 1500)}
Current probability of YES: ${(m.odds.yes * 100).toFixed(1)}%

Using ONLY the SOURCES below, find ONE dated, verifiable FACT (not opinion, not a prediction)
that changes how likely YES is and that the market has probably NOT priced in yet.
${avoid.length ? 'Do NOT reuse these facts:\n- ' + avoid.join('\n- ') : ''}

Return JSON:
{"found": true or false,
 "side": "yes" or "no",
 "fact": "one sentence stating the fact",
 "factDate": "YYYY-MM-DD",
 "sourceIndex": number of the source used,
 "sourceQuote": "words copied EXACTLY from that source's TEXT (max 30 words)",
 "newProbabilityYes": 0 to 1,
 "whyNotPriced": "one sentence"}
If no source has a solid, new, relevant fact, return {"found": false}.

SOURCES:
${list}`, Finding);

  if (f.found && f.sourceIndex !== undefined && sources[f.sourceIndex]) f.sourceUrl = sources[f.sourceIndex].url;
  return f;
}