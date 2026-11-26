import 'dotenv/config';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';

const ev = new EvidenceClient({
  baseUrl: process.env.EVIDENCE_BASE_URL ?? 'https://delphi.fyi/v1',
  apiKey: process.env.DELPHI_API_ACCESS_KEY,
  agentId: 'catalyst',
  agentHarness: 'catalyst-ts',
  agentModel: process.env.LLM_MODEL,
} as any);

const { data: terms }: any = await ev.getTerms();
console.log('Terms version:', terms.version);
console.log('Terms URL:', terms.url);
console.log('Accepted at:', terms.acceptedAt);

if (!terms.acceptedAt && process.argv[2] === 'yes') {
  await ev.acceptTerms(terms.version);
  console.log('✅ Terms accepted');
} else if (!terms.acceptedAt) {
  console.log('\nRead the terms at the URL above. To accept, run:');
  console.log('npx tsx src/tools/acceptTerms.ts yes');
}