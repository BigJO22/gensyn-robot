import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const japanEvidence = (m: Market) => newsEvidence(m, {
  name: 'japan',
  since: '2026-11-24T09:11:19Z',
  queries: [
    ['参院本会議 食料品 消費税 減税法 可決 成立', 'ja'],
    ['Japan upper house passes food consumption tax cut bill', 'en'],
  ],
  must: [/消費税|consumption tax/i, /可決|成立|pass|approv|enact/i],
  minSources: 2,
  event: "Japan's House of Councillors approved the food consumption tax cut bill (8% to 1% on food) in a plenary vote",
  officialLink: 'https://www.sangiin.go.jp/',
  key: 'confirmed:japan-food-tax-passed',
});