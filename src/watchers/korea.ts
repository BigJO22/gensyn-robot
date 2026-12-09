import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const koreaEvidence = (m: Market) =>
  newsEvidence(m, {
    name: 'korea',

    since: '2026-11-24T09:07:59Z',

    queries: [
      [
        '대한민국 국회 2027년도 예산안 본회의 최종 통과',
        'ko',
      ],
      [
        'South Korea National Assembly 2027 budget final plenary passage',
        'en',
      ],
      [
        '2027 South Korean budget National Assembly plenary vote approved',
        'en',
      ],
    ],

    must: [
      /예산|budget/i,
      /국회|National Assembly/i,
      /본회의|plenary session|plenary vote/i,
      /통과|가결|passed|approved/i,
    ],

    minSources: 3,

    event:
      'The Korean National Assembly passed the 2027 fiscal-year budget bill in a final plenary vote.',

    officialLink: 'https://www.assembly.go.kr/',

    key: 'confirmed:korea-budget-passed',
  });