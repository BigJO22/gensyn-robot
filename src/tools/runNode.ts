import { fetchMarkets } from '../markets';
import { nodejsEvidence } from '../watchers/nodejs';
import { submit } from '../submit';

const m = (await fetchMarkets()).find(x => x.question.includes('nodejs.org/dist/index.json'));
if (!m) { console.log('Node.js market not found or closed for evidence'); process.exit(0); }

const e = await nodejsEvidence(m);
if (e && e.key.startsWith('listed:')) {
  console.log('🔔 CATALYST FIRED: the deciding release is listed!');
  await submit(e);
} else {
  console.log('👀 Watching Node.js: v26.14.0 not listed yet. Nothing sent.');
  if (e) console.log('(status: ' + e.note.slice(0, 160) + '...)');
}