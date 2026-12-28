// Rétrospective (#192) : bilan d'une année (page/recap-calcul.js) et textes, sur de petites tables écrites à la main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUES } from './page/dico.js';
import { vueClaude } from './page/claude.js';
import { SANS_DOSSIER, vueAntigravity } from './page/antigravity.js';
import { nommerDossier, numeroterDossiers } from './page/dossiers.js';
import { anneesActives } from './page/navigation.js';
import { calculerBilan } from './page/recap-calcul.js';
import { TEXTES } from './page/recap-textes.js';
import { calculerChiffresCles } from './page/vue-calcul.js';

const ok = data => ({ status: 'ok', data });
const ligne = (jour, modele, appels, cout, autres = {}) => ({
  jour, modele, appels, cout, jetons: appels * 100, lectureCache: appels * 90, sansTarif: false, ...autres,
});
// Export de Claude Code réduit à ce que lit la rétrospective ; lecture des journaux le 20 décembre
const exporter = (details, autres = {}) => ({
  details: ok(details), modeles: ok([]), jours: ok([]), sessions: ok([]),
  heures: ok(details.map(r => ({ ...r, heure: 9 }))),
  reglages: ok([{ timeZone: 'Europe/Paris', genereLe: '2026-12-20T12:00:00Z' }]),
  ...autres,
});
// recap : entrée de Claude Code dans _recap.json, absente d'un export d'avant
const bilanDe = (details, { recap, ...autres } = {}, annee = '2026') => (
  calculerBilan({ ...vueClaude(exporter(details, autres)), recap }, annee)
);
const jourDe = (bilan, jour) => bilan.jours.find(j => j.jour === jour);

test('totaux : l’année choisie seulement, jamais l’année voisine', () => {
  const details = [
    ligne('2025-12-31', 'Opus 5.5', 7, 70), ligne('2026-01-01', 'Opus 5.5', 2, 3),
    ligne('2026-01-02', 'Haiku 5.5', 1, 1),
  ];
  const bilan = bilanDe(details);
  assert.deepEqual(bilan.total, { appels: 3, cout: 4, jetons: 300, lectureCache: 270 });
  assert.equal(bilan.joursActifs, 2);
  assert.equal(bilan.du, '2026-01-01');
  assert.deepEqual(anneesActives(vueClaude(exporter(details))), ['2025', '2026']);
  assert.equal(bilanDe(details, {}, '2024'), null);
});

// Les deux pages partagent leurs sommes : la même année doit y donner les mêmes chiffres
test('mêmes totaux que les chiffres clés du tableau de bord pour la même année', () => {
  const tables = vueClaude(exporter([
    ligne('2025-12-31', 'Opus 5.5', 7, 70), ligne('2026-01-05', 'Opus 5.5', 2, 3),
    ligne('2026-01-05', 'Nouveau 1', 4, 0, { sansTarif: true }), ligne('2026-06-07', 'Haiku 5.5', 1, 1),
  ], { sessions: ok([{ jour: '2026-01-05', jourFin: '2026-01-06' }, { jour: '2025-12-31', jourFin: '2025-12-31' }]) }));
  const cles = calculerChiffresCles({
    periode: '2026', table: nom => tables[nom], champ: () => 'cout', enJetons: () => false,
    premierJour: () => '2025-12-31', dernierJour: () => '2026-06-07',
  });
  const { total, joursActifs, sessions } = calculerBilan(tables, '2026');
  assert.deepEqual(
    [total.appels, total.cout, total.jetons, joursActifs, sessions],
    [cles.appels, cles.cout, cles.jetons, cles.joursActifs, cles.sessions],
  );
  assert.deepEqual([total.appels, total.cout, joursActifs, sessions], [7, 4, 2, 1]);
});

test('mois sans réponse : inconnu dès qu’un seul de ses jours l’est, 0 seulement s’il est tout observé', () => {
  const { mois } = bilanDe([ligne('2026-08-20', 'Opus 5.5', 1, 1), ligne('2026-11-30', 'Opus 5.5', 1, 1)], {
    jours: ok([{ jour: '2026-09-15', appels: 0, manque: 'panne' }]),
  });
  const lus = [8, 9, 11].map(i => [mois[i].etat, mois[i].cout]); // septembre, octobre, décembre
  assert.deepEqual(lus, [['inconnu', null], ['repos', 0], ['inconnu', null]]);
});

test('sans heure de lecture : les relevés s’arrêtent au dernier jour connu', () => {
  const bilan = bilanDe([ligne('2026-12-10', 'Opus 5.5', 1, 1), ligne('2026-12-12', 'Opus 5.5', 1, 1)], {
    reglages: ok([{ timeZone: 'Europe/Paris' }]),
  });
  assert.equal(jourDe(bilan, '2026-12-11').etat, 'repos');
  assert.equal(bilan.au, '2026-12-12');
  assert.deepEqual(bilan.hebdo.appels, [null, null, null, 1, 0, 1, null]); // du jeudi au samedi
});

test('calendrier : repos entre les relevés, inconnu avant, après et dans un trou déclaré', () => {
  const bilan = bilanDe([ligne('2026-12-10', 'Opus 5.5', 1, 1), ligne('2026-12-15', 'Opus 5.5', 1, 1)], {
    jours: ok([{ jour: '2026-12-12', appels: 0, manque: 'panne' }, { jour: '2026-12-13', appels: 0, manque: '' }]),
  });
  const etats = ['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-13', '2026-12-20', '2026-12-21']
    .map(jour => jourDe(bilan, jour).etat);
  assert.deepEqual(etats, ['inconnu', 'actif', 'inconnu', 'repos', 'repos', 'inconnu']);
  assert.equal(jourDe(bilan, '2026-12-12').appels, null);
  assert.equal(jourDe(bilan, '2026-12-13').appels, 0);
  assert.equal(bilan.joursObserves, 10); // du 10 au 20 décembre, moins le trou
  assert.deepEqual([bilan.du, bilan.au], ['2026-12-10', '2026-12-20']);
});

test('calendrier : 366 jours une année bissextile', () => {
  const bilan = bilanDe([ligne('2028-02-29', 'Opus 5.5', 1, 1)], {}, '2028');
  assert.equal(bilan.jours.length, 366);
  assert.equal(jourDe(bilan, '2028-02-29').etat, 'actif');
});

test('série : jours consécutifs, coupée par un repos ; la première à égalité', () => {
  const jours = ['2026-11-01', '2026-11-02', '2026-11-04', '2026-11-05'];
  const bilan = bilanDe(jours.map(jour => ligne(jour, 'Opus 5.5', 1, 1)));
  assert.deepEqual(bilan.serie, { nombre: 2, du: '2026-11-01', au: '2026-11-02' });
});

test('prix inconnu : coût null et non 0, réponses sans tarif comptées, jamais le record', () => {
  const sansTarif = ligne('2026-11-02', 'Nouveau 1', 50, 0, { sansTarif: true });
  const seul = bilanDe([sansTarif]);
  assert.equal(seul.total.cout, null);
  assert.equal(seul.record, null);
  assert.equal(bilanDe([ligne('2026-11-02', 'Gratuit 1', 1, 0)]).record, null, 'un jour à 0 $ n’est pas un record');
  assert.equal(seul.mois[10].cout, null);
  assert.equal(seul.mois[10].etat, 'actif');
  const mele = bilanDe([sansTarif, ligne('2026-11-03', 'Opus 5.5', 1, 2)]);
  assert.equal(mele.total.cout, 2);
  assert.equal(mele.sansPrix, 50);
  assert.equal(mele.record.jour, '2026-11-03');
});

test('modèles : les trois plus chers dans l’ordre d’apparition, le reste réuni, total du mois gardé', () => {
  const bilan = bilanDe([
    ligne('2026-10-01', 'Haiku 5.5', 1, 1), ligne('2026-10-02', 'Opus 5.6', 1, 8),
    ligne('2026-10-03', 'Sonnet 5.5', 1, 4), ligne('2026-10-04', 'Opus 5.5', 1, 6),
  ]);
  assert.deepEqual(bilan.modeles.map(m => m.modele), ['Opus 5.6', 'Sonnet 5.5', 'Opus 5.5']);
  assert.equal(bilan.autres, true);
  assert.deepEqual(bilan.mois[9].parts, [
    { modele: 'Opus 5.6', cout: 8 }, { modele: 'Sonnet 5.5', cout: 4 }, { modele: 'Opus 5.5', cout: 6 },
    { modele: null, cout: 1 },
  ]);
  assert.equal(bilan.mois[9].cout, 19);
  assert.deepEqual([bilan.mois[8].etat, bilan.mois[8].cout], ['inconnu', null]);
  assert.deepEqual([bilan.mois[10].etat, bilan.mois[10].cout], ['repos', 0]);
});

test('rythme : pic, part de la nuit et jour de la semaine ; table des heures absente = inconnu', () => {
  const details = [ligne('2026-11-16', 'Opus 5.5', 3, 1), ligne('2026-11-22', 'Opus 5.5', 1, 1)]; // lundi, dimanche
  const heures = ok([{ ...details[0], heure: 23 }, { ...details[1], heure: 5 }]);
  const { horaire, hebdo } = bilanDe(details, { heures });
  assert.deepEqual([horaire.pic, horaire.nuit], [23, 0.25]);
  assert.deepEqual(hebdo, { appels: [3, 0, 0, 0, 0, 0, 1], pic: 0 });
  assert.equal(bilanDe(details, { heures: undefined }).horaire, null);
});

test('activité et résumés : lus dans la table de l’année, inconnus sans elle', () => {
  const details = [ligne('2026-11-16', 'Opus 5.5', 3, 1)];
  const annees = [{
    annee: '2026', activiteDebut: '2026-11-16T09:00:00.000Z', activiteFin: '2026-11-16T10:30:00.000Z', compactages: 4,
  }];
  const bilan = bilanDe(details, { recap: { annees } });
  assert.equal(bilan.activite.duree, 90 * 60e3);
  assert.equal(bilan.compactages, 4);
  const ancien = bilanDe(details);
  assert.equal(ancien.activite, null);
  assert.equal(ancien.compactages, null);
});

test('Antigravity : même forme de bilan, compteur non fourni gardé null', () => {
  const r = { ...ligne('2026-12-04', 'gemini-4-carbon', 2, 3), jetons: 200, lectureCache: null, appelsSansTarif: 0,
    appelsIncomplets: 2 };
  const bilan = calculerBilan(vueAntigravity({
    reglages: ok([{ timeZone: 'Europe/Paris' }]), reglages_antigravity: ok([{ genereLe: '2026-12-05T12:00:00Z' }]),
    jours_antigravity: ok([r]), projets_antigravity: ok([]), modeles_antigravity: ok([r]), sessions_antigravity: ok([]),
    compactages_antigravity: ok([]),
  }), '2026');
  assert.deepEqual(bilan.total, { appels: 2, cout: 3, jetons: 200, lectureCache: null });
  assert.deepEqual([bilan.sansPrix, bilan.incompletes], [0, 2]);
  assert.deepEqual([bilan.du, bilan.au], ['2026-12-04', '2026-12-05']);
  assert.equal(bilan.compactages, null);
});

// projets : [dossier, modèle, coût, autres colonnes]
const projetsModeles = projets => projets.map(([projet, modele, cout, autres]) => ({
  annee: '2026', projet, modele, appels: 1, cout, appelsSansTarif: cout === null ? 1 : 0, appelsIncomplets: 0,
  ...autres,
}));

test('projets : les cinq plus chers puis les autres réunis, découpés par les modèles nommés de l’année', () => {
  const details = [ligne('2026-10-01', 'Opus 5.5', 9, 90), ligne('2026-10-02', 'Haiku 5.5', 1, 1)];
  const noms = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const table = projetsModeles([
    ...noms.map((nom, i) => [nom, 'Opus 5.5', 10 + i]), ['a', 'Haiku 5.5', 20],
    ['z', 'Opus 5.5', 99, { annee: '2025' }],
  ]);
  const { projets } = bilanDe(details, { recap: { projetsModeles: table } });
  assert.deepEqual(projets.map(p => [p.projet, p.nombre, p.cout, p.appels]), [
    ['a', 1, 30, 2], ['g', 1, 16, 1], ['f', 1, 15, 1], ['e', 1, 14, 1], ['d', 1, 13, 1], [null, 2, 23, 2],
  ]);
  assert.deepEqual(projets[0].parts, [{ modele: 'Opus 5.5', cout: 10 }, { modele: 'Haiku 5.5', cout: 20 }]);
  // Un sixième projet seul est nommé, pas réuni sous « autres »
  const six = bilanDe(details, { recap: { projetsModeles: table.filter(r => r.projet !== 'b') } }).projets;
  assert.deepEqual(six.map(p => p.projet), ['a', 'g', 'f', 'e', 'd', 'c']);
});

test('projets : prix inconnu gardé null et classé dernier ; table absente d’un export d’avant = null', () => {
  const details = [ligne('2026-10-01', 'Opus 5.5', 1, 1)];
  const { projets } = bilanDe(details, { recap: { projetsModeles: projetsModeles([
    ['a', 'Nouveau 1', null], ['b', 'Opus 5.5', 1],
    // Une réponse à 0 $ et une autre sans prix : inconnu aussi, comme sur le tableau de bord
    ['c', 'Gratuit 1', 0], ['c', 'Nouveau 1', null], ['d', 'Gratuit 1', 0],
  ]) } });
  assert.deepEqual(projets.map(p => [p.projet, p.cout, p.parts.length]), [
    ['b', 1, 1], ['d', 0, 0], ['c', null, 0], ['a', null, 0],
  ]);
  assert.equal(bilanDe(details).projets, null);
});

test('dossiers : un numéro commun aux deux outils, « sans dossier » jamais numéroté', () => {
  const brutes = {
    projets: ok([{ projet: 'x', cout: 5 }, { projet: 'commun', cout: 1 }]), sessions: ok([]),
    projets_antigravity: ok([
      { projet: SANS_DOSSIER, cout: 9 }, { projet: 'y', cout: 3 }, { projet: 'commun', cout: 2 },
    ]),
  };
  const tables = { projets: brutes.projets_antigravity };
  const numeros = numeroterDossiers({ source: 'antigravity', tables, brutes });
  const ecrire = (nom, masque, langue = 'fr') => (
    nommerDossier(nom, { source: 'antigravity', langue, masque, numeros: () => numeros })
  );
  const masques = ['commun', 'y', SANS_DOSSIER].map(nom => ecrire(nom, true));
  assert.deepEqual(masques, ['Dossier 2', 'Dossier 3', '(sans dossier)']);
  assert.deepEqual([ecrire('y', false), ecrire('y', true, 'en')], ['y', 'Folder 3']);
  assert.equal(numeros.nomDe(3), 'y');
  assert.equal(ecrire('jamais vu', true), 'Dossier 4');
});

// La page doit pouvoir disparaître du jour au lendemain : rien d'autre ne l'importe, ni ne lit ses données
test('débranchable : aucun fichier du tableau de bord n’importe recap*.js ni ne nomme _recap.json', () => {
  const lire = nom => readFileSync(new URL(`./page/${nom}`, import.meta.url), 'utf8');
  const autres = readdirSync(new URL('./page/', import.meta.url))
    .filter(f => /\.(js|html)$/.test(f) && !/^recap/.test(f));
  assert.ok(autres.includes('app.js') && autres.includes('entree-recap.js'));
  for (const nom of autres) assert.doesNotMatch(lire(nom), /['"/]recap[\w-]*\.js|_recap\.json|projetsModeles/, nom);
});

test('textes : mêmes clés et même nature dans chaque langue, aucun texte vide', () => {
  const nature = textes => Object.fromEntries(Object.entries(textes).map(([cle, v]) => [cle, [typeof v, v.length]]));
  // Longueur d'une fonction : ses paramètres ; d'une liste : ses éléments ; un texte n'est comparé que par sa nature
  const forme = textes => Object.entries(nature(textes))
    .map(([cle, [type, taille]]) => [cle, type, type === 'string' ? taille > 0 : taille]);
  assert.deepEqual(Object.keys(TEXTES).sort(), Object.keys(LANGUES).sort());
  for (const code of Object.keys(TEXTES)) assert.deepEqual(forme(TEXTES[code]), forme(TEXTES.fr), code);
});

test('textes : heures d’horloge', () => {
  assert.deepEqual([0, 9, 12, 23, 24].map(TEXTES.fr.heure), ['minuit', '9 h', 'midi', '23 h', 'minuit']);
  assert.deepEqual([0, 9, 12, 23, 24].map(TEXTES.en.heure), ['midnight', '9 AM', 'noon', '11 PM', 'midnight']);
});
