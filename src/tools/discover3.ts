import fs from 'node:fs';
import * as sdk from '@gensyn-ai/gensyn-delphi-sdk';

const EC: any = (sdk as any).EvidenceClient;
const names = new Set<string>();
let p = EC.prototype;
while (p && p !== Object.prototype) {
  Object.getOwnPropertyNames(p).forEach(n => names.add(n));
  p = Object.getPrototypeOf(p);
}
console.log('EVIDENCE FUNCTIONS:', [...names].join(', '));
for (const n of names) {
  if (n === 'constructor') continue;
  const d = Object.getOwnPropertyDescriptor(EC.prototype, n);
  if (d && typeof d.value === 'function') console.log('  ' + String(d.value).split('\n')[0].slice(0, 160));
}

const dir = 'node_modules/@gensyn-ai/gensyn-delphi-sdk';
console.log('\nSDK FILES:', fs.readdirSync(dir).join(', '));
for (const f of ['README.md', 'readme.md']) {
  const file = `${dir}/${f}`;
  if (!fs.existsSync(file)) continue;
  const t = fs.readFileSync(file, 'utf8');
  const i = t.search(/evidence/i);
  console.log('\nREADME EVIDENCE SECTION:\n' + (i >= 0 ? t.slice(Math.max(0, i - 300), i + 4000) : '(no evidence section)'));
  break;
}