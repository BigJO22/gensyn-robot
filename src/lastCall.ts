import type { Market } from './markets';
import type { Evidence } from './submit';

type Run = (m: Market) => Promise<Evidence | null>;

export function withLastCall(yesRun: Run, latest: () => Promise<string>, link: string, hoursBefore = 3): Run {
  return async (m: Market) => {
    const yes = await yesRun(m);
    if (yes) return yes;
    const left = Date.parse(m.evidenceCutoffAt) - Date.now();
    if (left > hoursBefore * 3600_000 || left <= 0) return null;
    const newest = await latest();
    const hoursLeft = Math.round((Date.parse(m.closesAt) - Date.now()) / 3600_000);
    const note = `As of ${new Date().toISOString()}, the official source ${link} still lists no release that meets the "Yes" condition of this market. The newest stable release listed there is ${newest}. The market closes at ${m.closesAt}, so only about ${hoursLeft} hours remain for a qualifying release to appear. The evidence points to "No".`;
    return { market: m.address, question: m.question, side: 'no', key: `lastcall:${m.address}`, note, links: [link] };
  };
}

export async function latestNode(): Promise<string> {
  const list: any[] = await (await fetch('https://nodejs.org/dist/index.json')).json();
  const r = list.find(x => !String(x.version).includes('-'));
  return r ? `${r.version} (dated ${r.date})` : 'unknown';
}

export async function latestBun(): Promise<string> {
  const list: any[] = await (await fetch('https://api.github.com/repos/oven-sh/bun/releases?per_page=10', { headers: { 'User-Agent': 'catalyst' } })).json();
  const r = list.find(x => !x.draft && !x.prerelease);
  return r ? `${r.tag_name} (published ${r.published_at})` : 'unknown';
}

export async function latestGo(): Promise<string> {
  const html = await (await fetch('https://go.dev/doc/devel/release')).text();
  const all = [...html.matchAll(/go(\d+\.\d+(?:\.\d+)?)\s*\(released (\d{4}-\d{2}-\d{2})\)/g)]
    .map(x => ({ v: x[1], d: x[2] }))
    .sort((a, b) => b.d.localeCompare(a.d));
  return all[0] ? `go${all[0].v} (released ${all[0].d})` : 'unknown';
}