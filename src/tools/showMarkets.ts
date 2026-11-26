import { fetchMarkets } from '../markets';

const words = (process.argv[2] ?? '49.3,Korean,Bundestag').split(',');
const markets = await fetchMarkets();

for (const m of markets.filter(m => words.some(w => m.question.toLowerCase().includes(w.toLowerCase())))) {
  console.log('\n==================================================');
  console.log(m.question);
  console.log(`YES ${(m.odds.yes * 100).toFixed(1)}% | evidence cutoff ${m.evidenceCutoffAt} | closes ${m.closesAt}`);
  console.log(m.resolutionCriteria);
}