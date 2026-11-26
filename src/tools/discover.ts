import 'dotenv/config';
import * as sdk from '@gensyn-ai/gensyn-delphi-sdk';

console.log('SDK exports:', Object.keys(sdk).join(', '));

try {
  const client: any = new (sdk as any).DelphiClient();
  const names = new Set<string>();
  let p = Object.getPrototypeOf(client);
  while (p && p !== Object.prototype) {
    Object.getOwnPropertyNames(p).forEach(n => names.add(n));
    p = Object.getPrototypeOf(p);
  }
  console.log('Client functions:', [...names].sort().join(', '));
} catch (e) {
  console.log('Could not create client:', String(e));
}