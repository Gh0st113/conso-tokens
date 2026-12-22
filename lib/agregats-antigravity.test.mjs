// Calcul, tables et contrôles d'Antigravity : réponses inventées, attendus calculés à la main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agregerAntigravity, construireTablesAntigravity } from './agregats-antigravity.mjs';
import { controlerAntigravity } from './controles.mjs';
import { rattacher, SANS_DOSSIER } from './sources/antigravity-dossiers.mjs';

const TARIFS = { tarifs: { 'Opus 5.5': [4, 20, 0.2] }, paliers: {} };
const etape = (conversation, ts, modele, entree, lectureCache, sortie) => ({
  ts, conversation, modele, entree, lectureCache, sortie,
  ecritureCache: null, reflexion: null, ecriture5m: null, ecriture1h: null,
});
const CONVERSATIONS = new Map([
  ['mere-0001', { dossiers: ['/code/a'], parent: null }],
  ['fille-001', { dossiers: ['/code/b'], parent: 'mere-0001' }],
]);
const REPONSES = [
  // 23:30 UTC le 19 = le 20 à Paris. Sous-agent d'abord : la session garde quand même le dossier de la mère
  etape('fille-001', '2026-12-19T23:30:00Z', 'gemini-4-hydrogen-tiered-high', 1e6, 0, 1e6), // 1,50 + 7,50 = 9 $
  etape('mere-0001', '2026-12-20T10:00:00Z', 'gemini-4-carbon-medium', 1e6, 2e6, 1e5), // 4 + 0,40 + 2 = 6,40 $
  etape('mere-0001', '2026-12-20T11:00:00Z', 'gemini-4-carbon-high', 1e5, 5e5, null), // 0,40 + 0,10 = 0,50 $
  etape('mere-0001', '2026-12-21T10:00:00Z', 'claude-opus-5-5-high', 1e5, 0, 1e5), // 0,40 + 2 = 2,40 $
  etape('seule-001', '2026-12-21T12:00:00Z', 'modele-inconnu', 10, 20, 30), // sans tarif, sans dossier
];
const COMPACTAGES = [
  etape('mere-0001', '2026-12-20T10:30:00Z', null, 7, null, 3),
  etape('mere-0001', '2026-12-21T10:30:00Z', null, null, null, null),
];
const calculer = (reponses = REPONSES, compactages = COMPACTAGES) => agregerAntigravity({
  reponses: rattacher(reponses, CONVERSATIONS, cle => cle), compactages, ...TARIFS,
});
const tables = (...args) => construireTablesAntigravity(calculer(...args));
const extraire = (lignes, ...champs) => lignes.map(ligne => champs.map(champ => ligne[champ]));

test('total : coûts, prix supposé à part, modèle sans tarif et compteur manquant signalés', () => {
  const { total, sansTarif, supposes } = calculer();
  assert.equal(total.appels, 5);
  assert.equal(total.cout.toFixed(6), '18.300000'); // 9 + 6,40 + 0,50 + 2,40
  assert.deepEqual([total.coutSuppose, total.appelsSansTarif, total.appelsIncomplets], [9, 1, 1]);
  assert.deepEqual([total.entree, total.lectureCache, total.sortie], [2200010, 2500020, 1200030]);
  // Jamais fournis : null, et non 0
  assert.deepEqual([total.ecritureCache, total.reflexion, total.coutEcriture], [null, null, null]);
  assert.deepEqual([sansTarif, supposes], [['modele-inconnu'], ['gemini-4-hydrogen-tiered']]);
});

test('tables par jour de Paris, dossier et modèle', () => {
  const t = tables();
  assert.deepEqual(
    Object.keys(t), ['jours', 'projets', 'modeles', 'sessions', 'compactages'].map(nom => `${nom}_antigravity`),
  );
  assert.deepEqual(extraire(t.jours_antigravity, 'jour', 'cout', 'appels', 'jetons', 'coutSuppose'), [
    ['2026-12-20', 15.9, 3, 5700000, 9], ['2026-12-21', 2.4, 2, 200060, 0],
  ]);
  assert.deepEqual(extraire(t.projets_antigravity, 'jour', 'projet', 'cout'), [
    ['2026-12-20', '-code-b', 9], ['2026-12-20', '-code-a', 6.9], ['2026-12-21', '-code-a', 2.4],
    ['2026-12-21', SANS_DOSSIER, null],
  ]);
  // Deux efforts du même modèle : une seule ligne. Sans tarif : jetons comptés, coût inconnu et non 0
  assert.deepEqual(extraire(t.modeles_antigravity, 'modele', 'cout', 'jetons', 'appelsSansTarif', 'appelsIncomplets'), [
    ['gemini-4-hydrogen-tiered', 9, 2000000, 0, 0], ['gemini-4-carbon', 6.9, 3700000, 0, 1],
    ['claude-opus-5-5', 2.4, 200000, 0, 0], ['modele-inconnu', null, 60, 1, 0],
  ]);
});

test('sessions : sous-agent compté dans celle de sa mère, sans changer son dossier ni son contexte', () => {
  const [mere, seule] = tables().sessions_antigravity;
  assert.deepEqual(mere, {
    session: 'mere-000', projet: '-code-a', jour: '2026-12-20', jourFin: '2026-12-21', debut: '2026-12-19 23:30',
    modele: 'gemini-4-carbon', ctxMax: 3000000, sousAgents: 2000000, cout: 18.3, appels: 4, jetons: 5900000,
    entree: 2200000, ecritureCache: null, lectureCache: 2500000, sortie: 1200000, reflexion: null,
    coutSuppose: 9, appelsSansTarif: 0, appelsIncomplets: 1,
  });
  assert.deepEqual([seule.session, seule.projet, seule.cout, seule.sousAgents], ['seule-00', SANS_DOSSIER, null, 0]);
  // Sous-agent sans aucun compteur : jetons non fournis, et non 0
  const muet = [etape('fille-001', '2026-12-20T10:00:00Z', 'gemini-4-carbon', null, null, null)];
  const [session] = tables(muet, []).sessions_antigravity;
  assert.deepEqual([session.sousAgents, session.jetons, session.cout, session.appels], [null, null, null, 1]);
  assert.deepEqual(controlerAntigravity(calculer(muet, []), tables(muet, [])).anomalies, []);
});

test('compactages : à part, hors du total ; aucun jeton fourni → null', () => {
  assert.deepEqual(tables().compactages_antigravity, [
    { jour: '2026-12-20', appels: 1, jetons: 10, entree: 7, ecritureCache: null, lectureCache: null, sortie: 3,
      reflexion: null },
    { jour: '2026-12-21', appels: 1, jetons: null, entree: null, ecritureCache: null, lectureCache: null, sortie: null,
      reflexion: null },
  ]);
  assert.deepEqual(calculer(REPONSES, []).total, calculer().total);
});

test('même résultat quel que soit l’ordre de l’archive ; aucune réponse → tables vides, sans anomalie', () => {
  // Même seconde que la réponse précédente : l'heure seule ne suffit pas à les ordonner
  const reponses = [...REPONSES, { ...REPONSES[4], conversation: 'autre-001', modele: 'gemini-4-neon-low' }];
  const envers = calculer([...reponses].reverse(), [...COMPACTAGES].reverse());
  assert.equal(JSON.stringify(envers), JSON.stringify(calculer(reponses)));
  const vides = tables([], []);
  assert.ok(Object.values(vides).every(lignes => lignes.length === 0));
  assert.deepEqual(controlerAntigravity(calculer([], []), vides), { anomalies: [], aVerifier: [] });
});

test('contrôles : rien sur un calcul juste, sauf le modèle sans tarif, à vérifier', () => {
  assert.deepEqual(controlerAntigravity(calculer(), tables(), ['autre-id']), {
    anomalies: [], aVerifier: ['Antigravity : 1 réponse(s) sans tarif, coût inconnu : modele-inconnu'],
  });
});

test('contrôles : chaque défaut est vu', () => {
  const casser = [
    [t => { t.jours_antigravity[0].cout += 0.01; }, /somme cout de « jours_antigravity »/],
    [t => { t.projets_antigravity.pop(); }, /somme appels de « projets_antigravity »/],
    [t => { t.projets_antigravity[0].jetons++; }, /somme jetons de « projets_antigravity »/],
    [t => { t.modeles_antigravity[0].sortie++; }, /somme sortie de « modeles_antigravity »/],
    // 0 au lieu de « non fourni »
    [t => { t.sessions_antigravity[0].reflexion = 0; }, /somme reflexion de « sessions_antigravity » = 0 ≠ total null/],
    [t => { t.compactages_antigravity[0].entree = 8; }, /somme entree de « compactages_antigravity »/],
    [t => { t.jours_antigravity[0].jetons = NaN; }, /jours_antigravity\[0\]\.jetons = NaN/],
    [t => { t.jours_antigravity[0].coutSuppose = -1; }, /coutSuppose = -1/],
    [t => { t.projets_antigravity[0].projet = null; }, /projet = null/],
  ];
  for (const [defaut, attendu] of casser) {
    const t = tables();
    defaut(t);
    assert.match(controlerAntigravity(calculer(), t).anomalies.join('\n'), attendu);
  }
  const melange = controlerAntigravity(calculer(), tables(), ['mere-000']).anomalies;
  assert.match(melange.join(), /1 session\(s\) comptée\(s\) à la fois/);
});
