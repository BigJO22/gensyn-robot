import 'dotenv/config';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';

const tests = [
  { name: 'TESTNET app + testnet key', url: 'https://testnet.delphi.fyi', key: process.env.DELPHI_API_ACCESS_KEY },
  { name: 'MAINNET app + mainnet key', url: 'https://app.delphi.fyi', key: process.env.DELPHI_MAINNET_KEY },
];

for (const t of tests) {
  console.log(`\n=== ${t.name} (${t.url}) ===`);
  if (!t.key) { console.log('no key in .env, skipped'); continue; }
  const ev = new EvidenceClient({ baseUrl: `${t.url}/v1`, apiKey: t.key, agentId: 'catalyst' } as any);
  for (const [label, call] of [
    ['getTerms', () => ev.getTerms()],
    ['getLimits', () => ev.getLimits()],
    ['listSubmissions', () => ev.listSubmissions({})],
  ] as const) {
    try {
      const r: any = await call();
      console.log(`${label} OK ->`, JSON.stringify(r?.data ?? r).slice(0, 600));
    } catch (e: any) {
      console.log(`${label} FAILED ->`, e?.code ?? '', String(e?.message ?? e).slice(0, 200));
    }
  }
}

const m = await fetch('https://competition.delphi.fyi/markets.json');
const list: any = await m.json().catch(() => null);
console.log('\n=== competition markets.json ===');
console.log('count:', Array.isArray(list) ? list.length : '?', JSON.stringify(list)?.slice(0, 800));