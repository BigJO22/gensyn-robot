import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const franceEvidence = (m: Market) => newsEvidence(m, {
  name: 'france',
  since: '2026-11-28T00:00:00Z',
  queries: [
    ['49.3 PLFSS', 'fr'],
    ['49.3 budget Sécurité sociale', 'fr'],
  ],
  must: [/49[.,\-]?3/i, /PLFSS|s[ée]curit[ée] sociale|S[ée]cu/i],
  minSources: 3,
  event: 'The French Prime Minister formally invoked Article 49, alinéa 3 of the Constitution on the PLFSS 2027 (social security financing bill, not the PLF)',
  officialLink: 'https://www.assemblee-nationale.fr/dyn/actualites-accueil-hub',
  key: 'confirmed:france-493-plfss',
});