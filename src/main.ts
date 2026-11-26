import 'dotenv/config';
import { fetchMarkets, type Market } from './markets';
import { submit, type Evidence } from './submit';
import { nodejsEvidence } from './watchers/nodejs';
import { bunEvidence } from './watchers/bun';
import { goEvidence } from './watchers/go';
import { wikiEvidence } from './watchers/wikipedia';
import { ietfEvidence } from './watchers/ietf';
import { chessEvidence } from './watchers/chess';

type Watcher = { name: string; match: (m: Market) => boolean; run: (m: Market) => Promise<Evidence | null> };

const watchers: Watcher[] = [
  { name: 'Node.js', match: m => m.question.includes('nodejs.org/dist/index.json'),
    run: async m => { const e = await nodejsEvidence(m); return e && e.key.startsWith('listed:') ? e : null; } },
  { name: 'Bun', match: m => m.question.includes('oven-sh/bun'), run: bunEvidence },
  { name: 'Go', match: m => m.question.includes('go.dev/doc/devel/release'), run: goEvidence },
  { name: 'Wikipedia', match: m => m.question.includes('Wikipedia siteinfo'), run: wikiEvidence },
  { name: 'IETF', match: m => m.question.includes('IESG'), run: ietfEvidence },
  { name: 'Chess', match: m => m.question.includes('Sindarov'), run: chessEvidence },
];

const MIN = Number(process.env.CHECK_MINUTES ?? 5);

async function cycle() {
  const stamp = new Date().toISOString().slice(11, 16) + ' UTC';
  let markets: Market[] = [];
  try { markets = await fetchMarkets(); }
  catch (e) { console.log(`${stamp} ⚠️ market list error: ${e}`); return; }

  for (const w of watchers) {
    const m = markets.find(w.match);
    if (!m) { console.log(`${stamp} ${w.name}: market closed for evidence`); continue; }
    try {
      const e = await w.run(m);
      if (!e) { console.log(`${stamp} 👀 ${w.name}: nothing decisive yet`); continue; }
      console.log(`${stamp} 🔔 ${w.name}: CATALYST FIRED`);
      await submit(e);
    } catch (err: any) {
      console.log(`${stamp} ⚠️ ${w.name}: ${String(err?.message ?? err).slice(0, 200)}`);
    }
  }
}

console.log(`🚀 Catalyst running. DRY_RUN=${process.env.DRY_RUN}. Checking every ${MIN} min. Ctrl+C to stop.`);
await cycle();
setInterval(cycle, MIN * 60_000);