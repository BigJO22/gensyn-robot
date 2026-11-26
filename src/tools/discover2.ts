import 'dotenv/config';
import * as sdk from '@gensyn-ai/gensyn-delphi-sdk';

const show = (label: string, fn: any) =>
  console.log(`\n--- ${label} ---\n` + String(fn).slice(0, 400));

// 1. How listMarkets and fetchPricesForMarkets expect to be called
const client: any = new (sdk as any).DelphiClient();
show('listMarkets', client.listMarkets);
show('fetchPricesForMarkets', client.fetchPricesForMarkets);

// 2. What EvidenceClient can do
const EC: any = (sdk as any).EvidenceClient;
const names = new Set<string>();
let p = EC.prototype;
while (p && p !== Object.prototype) {
  Object.getOwnPropertyNames(p).forEach(n => names.add(n));
  p = Object.getPrototypeOf(p);
}
console.log('\n--- EvidenceClient functions ---\n' + [...names].sort().join(', '));
show('EvidenceClient constructor', EC);

// 3. Try fetching real markets
try {
  const res = await client.listMarkets();
  const list = Array.isArray(res) ? res : res.markets ?? res.data ?? res.items ?? [];
  console.log('\n--- listMarkets result ---');
  console.log('Top-level keys:', Array.isArray(res) ? '(array)' : Object.keys(res).join(', '));
  console.log('Number of markets:', list.length);
  console.log('First market:', JSON.stringify(list[0], null, 2)?.slice(0, 1500));
} catch (e) {
  console.log('\nlistMarkets error:', String(e));
}