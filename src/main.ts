import 'dotenv/config';
import { fetchMarkets, type Market } from './markets';
import { submit, type Evidence } from './submit';
import { nodejsEvidence } from './watchers/nodejs';
import { bunEvidence } from './watchers/bun';
import { goEvidence } from './watchers/go';
import { wikiEvidence } from './watchers/wikipedia';
import { ietfEvidence } from './watchers/ietf';
import { chessEvidence } from './watchers/chess';
import { koreaEvidence } from './watchers/korea';
import { bundestagEvidence } from './watchers/bundestag';
import { franceEvidence } from './watchers/france493';
import { japanEvidence } from './watchers/japan';
import { withLastCall, latestNode, latestBun, latestGo } from './lastCall';

type Watcher = { name: string; match: (m: Market) => boolean; run: (m: Market) => Promise<Evidence | null> };

const nodeYes = async (m: Market) => { const e = await nodejsEvidence(m); return e && e.key.startsWith('listed:') ? e : null; };

const watchers: Watcher[] = [
  { name: 'Node.js', match: m => m.question.includes('nodejs.org/dist/index.json'), run: withLastCall(nodeYes, latestNode, 'https://nodejs.org/dist/index.json') },
  { name: 'Bun', match: m => m.question.includes('oven-sh/bun'), run: withLastCall(bunEvidence, latestBun, 'https://github.com/oven-sh/bun/releases') },
  { name: 'Go', match: m => m.question.includes('go.dev/doc/devel/release'), run: withLastCall(goEvidence, latestGo, 'https://go.dev/doc/devel/release') },
  { name: 'Wikipedia', match: m => m.question.includes('Wikipedia siteinfo'), run: wikiEvidence },
  { name: 'IETF', match: m => m.question.includes('IESG'), run: ietfEvidence },
  { name: 'Chess', match: m => m.question.includes('Sindarov'), run: chessEvidence },
  { name: 'Korea budget', match: m => m.question.includes('Korean National Assembly'), run: koreaEvidence },
  { name: 'Bundestag PNOG', match: m => m.question.includes('Pflegeneuordnungsgesetz'), run: bundestagEvidence },
  { name: 'France 49.3', match: m => m.question.includes('49.3'), run: franceEvidence },
  { name: 'Japan tax bill', match: m => m.question.includes('House of Councillors'), run: japanEvidence },
];

const MIN = Number(process.env.CHECK_MINUTES ?? 5);

async function cycle() {
  console.log(`\n⏰ ${new Date().toISOString()} checking...`);
  let markets: Market[];
  try { markets = await fetchMarkets(); }
  catch (err: any) { console.log('⚠️ could not load markets:', err.message); return; }
  for (const w of watchers) {
    const m = markets.find(w.match);
    if (!m) { console.log(`➖ ${w.name}: market not open for evidence`); continue; }
    try {
      const e = await w.run(m);
      if (!e) { console.log(`👀 ${w.name}: nothing decisive yet`); continue; }
      console.log(`🔔 CATALYST FIRED: ${w.name} → ${e.side.toUpperCase()}`);
      await submit(e);
    } catch (err: any) {
      console.log(`⚠️ ${w.name}: ${err.message}`);
    }
  }
}

console.log(`🚀 Catalyst running. DRY_RUN=${process.env.DRY_RUN}. Checking every ${MIN} min. Ctrl+C to stop.`);
await cycle();
if (process.env.RUN_ONCE === 'true') process.exit(0);
setInterval(cycle, MIN * 60_000);