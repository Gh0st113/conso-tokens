// Tests purs de lib/annees.mjs : petites réponses écrites à la main, durées calculées à la main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumerAnnees } from './annees.mjs';

const reponses = (...instants) => instants.map(ts => ({ ts, sousAgent: false }));
const resumer = (liste, options = {}) => resumerAnnees({ reponses: liste, ...options });

test('activité : la plus longue suite sans pause de plus de 15 min, la première à durée égale', () => {
  const [annee] = resumer(reponses(
    '2026-11-17T13:00:00Z', '2026-11-17T13:15:00Z', // 15 min juste : même activité
    '2026-11-17T13:30:01Z', '2026-11-17T13:40:01Z', // 15 min 1 s : une autre, de 10 min
    '2026-11-18T09:00:00Z', '2026-11-18T09:15:00Z', // 15 min aussi, mais plus tard
  ));
  assert.deepEqual(annee, {
    annee: '2026', activiteDebut: '2026-11-17T13:00:00.000Z', activiteFin: '2026-11-17T13:15:00.000Z', compactages: 0,
  });
});

test('activité : ordre des réponses indifférent', () => {
  const liste = reponses('2026-11-17T13:10:00Z', '2026-11-17T13:00:00Z', '2026-11-17T13:20:00Z');
  assert.deepEqual(resumer(liste), resumer([...liste].reverse()));
  assert.equal(resumer(liste)[0].activiteFin, '2026-11-17T13:20:00.000Z');
});

test('activité : des réponses isolées n’en font pas une, null et non 0', () => {
  const [annee] = resumer(reponses('2026-11-17T13:00:00Z', '2026-11-18T13:00:00Z'));
  assert.equal(annee.activiteDebut, null);
  assert.equal(annee.activiteFin, null);
});

test('activité : un sous-agent ne la prolonge pas, mais son année a une ligne', () => {
  const liste = [
    ...reponses('2026-11-17T13:00:00Z', '2026-11-17T13:10:00Z'),
    { ts: '2026-11-17T13:20:00Z', sousAgent: true }, { ts: '2025-11-17T13:20:00Z', sousAgent: true },
  ];
  assert.deepEqual(resumer(liste).map(a => [a.annee, a.activiteFin]), [
    ['2025', null], ['2026', '2026-11-17T13:10:00.000Z'],
  ]);
});

test('années : dans le fuseau configuré, activité et résumés coupés au 1er janvier', () => {
  // 23:50 et 00:00 à Paris : une réponse isolée de chaque côté. À New York, les deux sont encore en 2026.
  const liste = reponses('2026-12-31T22:50:00Z', '2026-12-31T23:00:00Z');
  const compactages = [{ ts: '2026-12-31T22:55:00Z' }, { ts: '2026-12-31T23:05:00Z' }];
  assert.deepEqual(resumer(liste, { compactages }).map(a => [a.annee, a.activiteDebut, a.compactages]), [
    ['2026', null, 1], ['2027', null, 1],
  ]);
  assert.deepEqual(resumer(liste, { compactages, fuseau: 'America/New_York' }), [{
    annee: '2026', activiteDebut: '2026-12-31T22:50:00.000Z', activiteFin: '2026-12-31T23:00:00.000Z', compactages: 2,
  }]);
});

test('années : aucune réponse, aucune ligne', () => assert.deepEqual(resumer([]), []));
