import { fetchMarkets } from '../markets';
import { researchDetailed } from '../research';
import { saveResearchRun } from '../researchStore';

const markets = await fetchMarkets();

console.log(`${markets.length} markets open for evidence:\n`);

markets.forEach((m, i) =>
  console.log(
    `[${i}] YES ${(m.odds.yes * 100).toFixed(0)}% | ${m.question.slice(0, 90)}`
  )
);

const idx = process.argv[2] !== undefined
  ? Number(process.argv[2])
  : -1;

const pick = idx >= 0
  ? markets[idx]
  : markets
      .filter(m => m.odds.yes > 0.2 && m.odds.yes < 0.8)
      .sort(
        (a, b) =>
          Number(b.pots.judgement) - Number(a.pots.judgement)
      )[0] ?? markets[0];

if (!pick) {
  console.log('No open markets available for research.');
  process.exit(0);
}

console.log(`\nRESEARCHING: ${pick.question}`);
console.log('(this can take 1-2 minutes)\n');

try {
  const result = await researchDetailed(pick);

  console.log('\nRESEARCH STATUS:', result.status);
  console.log('\nFINDING:', JSON.stringify(result.finding, null, 2));

  console.log('\nSEARCH QUERIES:');
  result.queries.forEach((query, index) => {
    console.log(`${index + 1}. ${query}`);
  });

  console.log(`\nSEARCH RESULTS FOUND: ${result.searchResultCount}`);
  console.log(`SOURCES RECORDED: ${result.sources.length}`);

  console.log('\nSOURCE DETAILS:');
  result.sources.forEach(source => {
    console.log(
      `[${source.position}] ${source.retrieved ? 'READ' : 'FAILED'} | ${source.title}`
    );
    console.log(`URL: ${source.url}`);
    console.log(`Reason: ${source.readReason}`);
  });

  console.log('\nVERIFICATION:', JSON.stringify(result.verification, null, 2));
  console.log('\nRESEARCH REASON:', result.reason);

  saveResearchRun({
    marketId: pick.address,
    marketQuestion: pick.question,
    research: result,
  });

  console.log('\nFull research process saved to SQLite.');

} catch (error) {
  const message = error instanceof Error
    ? error.message
    : String(error);

  console.error('\nResearch failed:', message);

  saveResearchRun({
    marketId: pick.address,
    marketQuestion: pick.question,
    research: {
      finding: { found: false },
      queries: [],
      searchResultCount: 0,
      sources: [],
      verification: null,
      status: 'error',
      reason: message,
    },
  });

  console.log('Failed research attempt saved to SQLite.');
}