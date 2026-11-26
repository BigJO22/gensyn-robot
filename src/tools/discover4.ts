import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { EvidenceClient } from '@gensyn-ai/gensyn-delphi-sdk';

const dir = 'node_modules/@gensyn-ai/gensyn-delphi-sdk';

// 1. README parts about the competition and markets.json
const readme = fs.readFileSync(`${dir}/README.md`, 'utf8');
for (const word of ['markets.json', 'Competition networks', 'evidence-starter']) {
  let i = readme.indexOf(word);
  let shown = 0;
  while (i >= 0 && shown < 2) {
    console.log(`\n=== README near "${word}" ===\n` + readme.slice(Math.max(0, i - 200), i + 1200));
    i = readme.indexOf(word, i + 1200); shown++;
  }
}

// 2. Website addresses built into the SDK
const urls = new Set<string>();
const walk = (d: string) => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.(js|cjs|mjs)$/.test(f))
      (fs.readFileSync(p, 'utf8').match(/https?:\/\/[a-zA-Z0-9.\-]+[^\s"'`)]*/g) ?? [])
        .filter(u => /delphi|gensyn/i.test(u)).forEach(u => urls.add(u));
  }
};
walk(`${dir}/dist`);
console.log('\n=== URLS IN SDK ===\n' + [...urls].join('\n'));

// 3. Test likely addresses (read-only, sends nothing)
const candidates = [
  process.env.EVIDENCE_BASE_URL,
  'https://agent-competition.gensyn.ai',
  'https://competition.delphi.fyi',
  'https://app.delphi.fyi',
  'https://delphi-api.gensyn.ai',
].filter(Boolean) as string[];

for (const c of candidates) {
  console.log(`\n=== TESTING ${c} ===`);
  try {
    const r = await fetch(`${c}/markets.json`);
    const txt = await r.text();
    console.log(`markets.json -> ${r.status} ${txt.slice(0, 300)}`);
  } catch (e) { console.log('markets.json -> error', String(e)); }
  try {
    const ev = new EvidenceClient({ baseUrl: `${c}/v1`, apiKey: process.env.DELPHI_API_ACCESS_KEY, agentId: 'catalyst' } as any);
    const t: any = await ev.getTerms();
    console.log('getTerms ->', JSON.stringify(t.data));
    const l: any = await ev.getLimits();
    console.log('getLimits ->', JSON.stringify(l.data).slice(0, 500));
  } catch (e: any) { console.log('evidence API ->', e?.code ?? '', String(e).slice(0, 200)); }
}