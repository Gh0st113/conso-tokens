// Tests purs de lib/recap.mjs : petites réponses écrites à la main, durées et coûts calculés à la main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construireRecap, resumerAnnees } from './recap.mjs';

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

// Une source réduite à ce que lit construireRecap : deux dossiers et deux modèles, dont un sans tarif
const ligneRecap = (projet, modele, appels, cout, autres = {}) => (
  { annee: '2026', projet, modele, appels, cout, sortie: appels * 10, ...autres }
);
const PROJETS_MODELES = [
  ligneRecap('secret-a', 'Opus 5.5', 2, 3), ligneRecap('secret-b', 'Opus 5.5', 2, 1), ligneRecap('secret-a', 'X', 1, 0),
];
const ANNEE = {
  annee: '2026', activiteDebut: '2026-11-17T13:00:00.000Z', activiteFin: '2026-11-17T13:15:00.000Z', compactages: 0,
};
const jour = '2026-11-17';
const PAR_JOUR = {
  projets: [{ jour, projet: 'secret-a', appels: 3, jetons: 30 }, { jour, projet: 'secret-b', appels: 2, jetons: 20 }],
  modeles: [
    { jour, modele: 'Opus 5.5', appels: 4, jetons: 40, cout: 4 },
    { jour, modele: 'X', appels: 1, jetons: 10, cout: 0 },
  ],
};
const construire = (recap, parJour = PAR_JOUR) => construireRecap(
  [{ id: 'claude', donnees: { recap, sansTarif: ['X'] }, ...parJour }],
  { jetonsDe: v => v.sortie, fuseau: 'Europe/Paris' },
);
const anomalies = ({ annees = [ANNEE], projetsModeles = PROJETS_MODELES }) => (
  construire({ annees, projetsModeles }).anomalies.join(' | ')
);

test('projets : coût inconnu et non 0 pour un modèle sans tarif, aucune anomalie sur des tables justes', () => {
  const { contenu, anomalies: trouvees } = construire({ annees: [ANNEE], projetsModeles: PROJETS_MODELES });
  assert.deepEqual(trouvees, []);
  assert.deepEqual(contenu.claude.annees, [ANNEE]);
  assert.deepEqual(contenu.claude.projetsModeles.map(r => [r.projet, r.modele, r.cout, r.jetons, r.appelsSansTarif]), [
    ['secret-a', 'Opus 5.5', 3, 20, 0], ['secret-b', 'Opus 5.5', 1, 20, 0], ['secret-a', 'X', null, 10, 1],
  ]);
});

test('données sans champ « recap » : source absente du fichier, aucune anomalie', () => {
  assert.deepEqual(construire(undefined), { contenu: {}, anomalies: [] });
});

test('contrôles des projets : doublon, réponses, jetons et coûts déplacés, sans jamais citer un dossier', () => {
  const changer = (...champs) => PROJETS_MODELES.map((r, i) => ({ ...r, ...champs[i] }));
  const cas = [
    [[...PROJETS_MODELES.slice(1), ligneRecap('secret-a', 'Opus 5.5', 1, 1), ligneRecap('secret-a', 'Opus 5.5', 1, 2)],
      /^rétrospective, claude : un même dossier, modèle et année y est deux fois$/],
    [changer({ appels: 1 }, { appels: 3 }),
      /^rétrospective, claude : 2 projet\(s\) sans les mêmes appels que par jour$/],
    // Même nombre de réponses et même total : seuls les jetons des deux dossiers sont intervertis
    [changer({ sortie: 5 }, { sortie: 35 }),
      /^rétrospective, claude : 2 projet\(s\) sans les mêmes jetons que par jour$/],
    [changer({ cout: 9 }), /^rétrospective, claude : 1 modele\(s\) sans les mêmes cout que par jour$/],
    [changer({ cout: NaN }), /1 modele\(s\) sans les mêmes cout/],
  ];
  for (const [projetsModeles, attendu] of cas) {
    const lues = anomalies({ projetsModeles });
    assert.match(lues, attendu);
    assert.doesNotMatch(lues, /secret/);
  }
});

test('contrôles des années : une ligne par année active, activité dans son année', () => {
  assert.equal(anomalies({ annees: [{ ...ANNEE, activiteDebut: null, activiteFin: null }] }), '');
  assert.match(anomalies({ annees: [] }), /aucune ligne pour 2026/);
  assert.match(anomalies({ annees: [ANNEE, ANNEE] }), /deux fois/);
  for (const faux of [{ activiteFin: null }, { activiteDebut: undefined, activiteFin: undefined },
    { activiteFin: ANNEE.activiteDebut }, { activiteFin: '2027-01-01T13:00:00.000Z' }]) {
    assert.match(anomalies({ annees: [{ ...ANNEE, ...faux }] }), /activité de/);
  }
});
