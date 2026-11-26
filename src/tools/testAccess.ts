import 'dotenv/config';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';

const ev = new EvidenceClient({
  baseUrl: process.env.EVIDENCE_BASE_URL ?? 'https://delphi.fyi/v1',
  apiKey: process.env.DELPHI_API_ACCESS_KEY,
  agentId: 'catalyst',
  agentHarness: 'catalyst-ts',
  agentModel: process.env.LLM_MODEL,
} as any);

for (const [label, call] of [
  ['LIMITS', () => ev.getLimits()],
  ['TERMS', () => ev.getTerms()],
] as const) {
  try {
    const r: any = await call();
    console.log(`${label} OK ->`, JSON.stringify(r.data));
  } catch (e: any) {
    console.log(`${label} FAILED ->`, e?.code ?? '', String(e?.message ?? e).slice(0, 200));
  }
}

const list: any = await (await fetch('https://competition.delphi.fyi/markets.json')).json();
console.log('\nMARKETS:', Array.isArray(list) ? list.length : '?');
console.log('FIRST MARKET:', JSON.stringify(Array.isArray(list) ? list[0] : list, null, 2)?.slice(0, 1500));