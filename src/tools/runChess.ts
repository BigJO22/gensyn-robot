import { fetchMarkets } from '../markets';
import { chessEvidence } from '../watchers/chess';

const m = (await fetchMarkets()).find(x => x.question.includes('Sindarov'));
if (!m) { console.log('Chess market not found or closed for evidence'); process.exit(0); }
console.log('MARKET:', m.question, '| YES now:', (m.odds.yes * 100).toFixed(1) + '%\n');
const e = await chessEvidence(m);
console.log(e ? `WOULD SUBMIT (side ${e.side.toUpperCase()}):\n${e.note}` : '👀 Score is level (or no games yet). Nothing to send.');