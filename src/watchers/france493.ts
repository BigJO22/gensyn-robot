import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const franceEvidence = (m: Market) =>
  newsEvidence(m, {
    name: 'france',

    since: '2026-11-28T00:00:00Z',

    queries: [
      [
        '49.3 PLFSS 2027 engagement responsabilite gouvernement',
        'fr',
      ],
      [
        'Premier ministre engagement responsabilite article 49.3 PLFSS 2027',
        'fr',
      ],
      [
        'Article 49.3 social security financing bill France 2027 formally invoked',
        'en',
      ],
    ],

    must: [
      /49[.,\-]?3/i,
      /PLFSS|budget de la s[eé]curit[eé] sociale|projet de loi de financement/i,
      /2027|d[eé]clench[eé]|activ[eé]|engag[eé]|invoqu[eé]/i,
    ],

    minSources: 3,

    event:
      'The French Prime Minister formally invoked Article 49, paragraph 3 of the Constitution on the 2027 PLFSS (social security financing bill), not the ordinary Finance Bill (PLF).',

    officialLink:
      'https://www.assemblee-nationale.fr/dyn/actualites-accueil-hub',

    key: 'confirmed:france-493-plfss',
  });