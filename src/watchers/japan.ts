import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const japanEvidence = (m: Market) =>
  newsEvidence(m, {
    name: 'japan',

    since: '2026-11-24T09:11:19Z',

    queries: [
      [
        '参議院本会議 食料品 消費税 8% 1% 法案 可決',
        'ja',
      ],
      [
        '参院本会議 食料品 消費税減税法案 成立',
        'ja',
      ],
      [
        'Japan House of Councillors plenary vote food consumption tax 8% to 1% bill',
        'en',
      ],
    ],

    must: [
      /消費税|consumption tax/i,
      /食料品|食品|food products|food items/i,
      /8\s*%|8％/,
      /1\s*%|1％/,
      /参議院本会議|参院本会議|House of Councillors plenary|plenary vote/i,
      /可決|成立|pass|approved|enacted/i,
    ],

    minSources: 3,

    event:
      "Japan's House of Councillors passed the food consumption tax reduction bill in a plenary vote, reducing the applicable food tax rate from 8% to 1%.",

    officialLink: 'https://www.sangiin.go.jp/',

    key: 'confirmed:japan-food-tax-passed',
  });