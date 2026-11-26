import { fetchMarkets } from '../markets';
import { koreaEvidence } from '../watchers/korea';
import { bundestagEvidence } from '../watchers/bundestag';
import { franceEvidence } from '../watchers/france493';
import { japanEvidence } from '../watchers/japan';
import { latestNode, latestBun, latestGo } from '../lastCall';

const markets = await fetchMarkets();
const tests = [
  { name: 'Korea', find: (q: string) => q.includes('Korean National Assembly'), run: koreaEvidence },
  { name: 'Bundestag', find: (q: string) => q.includes('Pflegeneuordnungsgesetz'), run: bundestagEvidence },
  { name: 'France', find: (q: string) => q.includes('49.3'), run: franceEvidence },
  { name: 'Japan', find: (q: string) => q.includes('House of Councillors'), run: japanEvidence },
];
for (const t of tests) {
  const m = markets.find(x => t.find(x.question));
  if (!m) { console.log(`\n${t.name}: market not open`); continue; }
  const e = await t.run(m);
  console.log(e ? `\n${t.name}: WOULD SUBMIT YES\n${e.note}` : `\n${t.name}: nothing decisive yet`);
}
console.log('\nLast-call sources:');
console.log('Node newest:', await latestNode());
console.log('Bun newest:', await latestBun());
console.log('Go newest:', await latestGo());