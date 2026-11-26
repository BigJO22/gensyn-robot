import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const bundestagEvidence = (m: Market) => newsEvidence(m, {
  name: 'bundestag',
  since: '2026-11-24T09:54:30Z',
  queries: [
    ['Pflegeneuordnungsgesetz Bundestag', 'de'],
    ['PNOG Bundestag Pflege beschlossen', 'de'],
  ],
  must: [/Pflegeneuordnung|PNOG|Pflegereform|Pflege/i, /beschlie|beschlo|verabschied|billigt|stimmt|Mehrheit/i],
  minSources: 2,
  event: 'The German Bundestag adopted the Pflegeneuordnungsgesetz (PNOG, BT-Drs. 21/8869) in its final third-reading (3. Lesung) vote',
  officialLink: 'https://dip.bundestag.de/suche?term=21%2F8869',
  key: 'confirmed:pnog-adopted',
});