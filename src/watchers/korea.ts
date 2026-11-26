import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const koreaEvidence = (m: Market) => newsEvidence(m, {
  name: 'korea',
  since: '2026-11-24T09:07:59Z',
  queries: [
    ['국회 2027년도 예산안 본회의 통과', 'ko'],
    ['South Korea National Assembly 2027 budget passed', 'en'],
  ],
  must: [/예산|budget/i, /통과|의결|가결|pass|approv/i],
  minSources: 2,
  event: 'The Korean National Assembly passed the 2027 fiscal-year budget bill in a plenary vote',
  officialLink: 'https://www.assembly.go.kr/',
  key: 'confirmed:korea-budget-passed',
});