import fs from 'node:fs';
const FILE = 'data/ledger.jsonl';

export function log(type: string, data: Record<string, any>) {
  fs.mkdirSync('data', { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify({ t: new Date().toISOString(), type, ...data }) + '\n');
}
export function all(): any[] {
  if (!fs.existsSync(FILE)) return [];
  return fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}
export const sentFor = (market: string) => all().filter(e => e.type === 'submitted' && e.market === market);