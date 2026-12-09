import fs from 'node:fs';

const FILE = 'data/ledger.jsonl';

export function log(type: string, data: Record<string, any>) {
  fs.mkdirSync('data', { recursive: true });

  fs.appendFileSync(
    FILE,
    JSON.stringify({
      t: new Date().toISOString(),
      type,
      ...data,
    }) + '\n'
  );
}

export function all(): any[] {
  if (!fs.existsSync(FILE)) return [];

  return fs.readFileSync(FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
}

export const sentFor = (market: string) =>
  all().filter(
    e => e.type === 'submitted' && e.market === market
  );

export const preparedBefore = (market: string, key: string) =>
  all().some(
    e =>
      e.type === 'dry_run' &&
      e.market === market &&
      e.key === key
  );