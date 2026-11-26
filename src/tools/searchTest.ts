import { bingNews, gdelt } from '../search';

const q = 'Swiss referendum turnout November 2026';
for (const [name, fn] of [['GDELT', gdelt], ['BING NEWS', bingNews]] as const) {
  const r = await fn(q);
  console.log(`\n${name}: ${r.length} results`);
  r.slice(0, 5).forEach(h => console.log('  -', h.date ?? '', '|', h.title, '|', h.url.slice(0, 80)));
}