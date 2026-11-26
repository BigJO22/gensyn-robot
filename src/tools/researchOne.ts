import { fetchMarkets } from '../markets';
import { research } from '../research';
import { verifySource } from '../verify';

const markets = await fetchMarkets();
console.log(`${markets.length} markets open for evidence:\n`);
markets.forEach((m, i) => console.log(`[${i}] YES ${(m.odds.yes * 100).toFixed(0)}% | ${m.question.slice(0, 90)}`));

const idx = process.argv[2] !== undefined ? Number(process.argv[2]) : -1;
const pick = idx >= 0 ? markets[idx]
  : markets.filter(m => m.odds.yes > 0.2 && m.odds.yes < 0.8)
      .sort((a, b) => Number(b.pots.judgement) - Number(a.pots.judgement))[0] ?? markets[0];

console.log(`\nRESEARCHING: ${pick.question}\n(this can take 1-2 minutes)`);
const f = await research(pick);
console.log('\nFINDING:', JSON.stringify(f, null, 2));

if (f.found && f.sourceUrl && f.sourceQuote) {
  console.log('\nCHECKING SOURCE...');
  console.log(await verifySource(f.sourceUrl, f.sourceQuote));
}