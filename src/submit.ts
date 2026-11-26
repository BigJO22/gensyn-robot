import 'dotenv/config';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';
import * as ledger from './ledger';

export const ev = new EvidenceClient({
  baseUrl: process.env.EVIDENCE_BASE_URL ?? 'https://delphi.fyi/v1',
  apiKey: process.env.DELPHI_API_ACCESS_KEY,
  agentId: 'catalyst',
  agentHarness: 'catalyst-ts',
  agentModel: process.env.LLM_MODEL ?? 'none',
} as any);

export type Evidence = {
  market: string; question: string; side: 'yes' | 'no';
  key: string;        // what the fact is, to avoid sending the same fact twice
  note: string; links: string[];
};

export async function submit(e: Evidence) {
  const mine = ledger.sentFor(e.market);
  if (mine.some(s => s.side !== e.side)) throw new Error('STOP: already backed the OTHER side of this market');
  if (mine.length >= 3) throw new Error('STOP: already 3 submissions on this market');
  if (mine.some(s => s.key === e.key)) throw new Error('STOP: this exact fact was already sent');
  if (e.note.length < 80 || e.note.length > 8000) throw new Error('STOP: note too short or too long');
  if (!e.links.length) throw new Error('STOP: no source link');

  if (process.env.DRY_RUN !== 'false') {
    ledger.log('dry_run', e);
    console.log(`🧪 DRY RUN (nothing sent). Side: ${e.side.toUpperCase()}\n${e.note}\nSource: ${e.links.join(', ')}`);
    return null;
  }

  const { data: limits }: any = await ev.getLimits();
  if (limits.submitsLeftThisHour <= 0) throw new Error(`STOP: hourly limit reached, resets ${limits.hourEndsAt}`);
  try {
    const { data: st }: any = await ev.getEntryState(e.market);
    console.log('Entry state:', JSON.stringify(st));
  } catch {}

  const { data }: any = await ev.submitEvidence({ marketAddress: e.market, note: e.note, links: e.links });
  ledger.log('submitted', { ...e, id: data.id, status: data.status });
  console.log(`✅ SUBMITTED  id: ${data.id}  status: ${data.status}`);
  return data;
}