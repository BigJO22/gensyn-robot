import type { Market } from '../markets';
import { newsEvidence } from '../news';

export const bundestagEvidence = (m: Market) =>
  newsEvidence(m, {
    name: 'bundestag',

    since: '2026-11-24T09:54:30Z',

    queries: [
      [
        'Pflegeneuordnungsgesetz PNOG Bundestag dritte Lesung beschlossen',
        'de',
      ],
      [
        'BT-Drs. 21/8869 Bundestag Schlussabstimmung PNOG',
        'de',
      ],
      [
        'Pflegeneuordnungsgesetz Bundestag final vote adopted',
        'en',
      ],
    ],

    must: [
  /Pflegeneuordnungsgesetz|PNOG|21\/8869/i,
],

    minSources: 3,

    event:
      'The German Bundestag adopted the Pflegeneuordnungsgesetz (PNOG, BT-Drs. 21/8869) in its final third-reading vote.',

    officialLink:
      'https://dip.bundestag.de/suche?term=21%2F8869',

    key: 'confirmed:pnog-adopted',
  });