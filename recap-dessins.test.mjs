// Rétrospective (#192) : dessins, export autonome et lien du tableau de bord, dans un DOM minimal (tests-dom.mjs).
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vueClaude } from './page/claude.js';
import { dessinerEntreeRecap } from './page/entree-recap.js';
import { calculerBilan } from './page/recap-calcul.js';
import { dessinerCarte, placerAnnotations } from './page/recap-carte.js';
import { dessinerChiffres, dessinerRecords, dessinerSemaine } from './page/recap-chiffres.js';
import { creerEcriture } from './page/recap-ecriture.js';
import { documentAutonome, figer } from './page/recap-export.js';
import { dessinerHorloge } from './page/recap-horloge.js';
import { dessinerOrbite } from './page/recap-orbite.js';
import { dessinerProjets } from './page/recap-projets.js';
import { dessinerSpectre } from './page/recap-spectre.js';
import { dessinerFond } from './page/recap-svg.js';
import { TEXTES } from './page/recap-textes.js';
import { Noeud, creerDocument } from './tests-dom.mjs';

const lirePage = nom => readFileSync(new URL(`./page/${nom}`, import.meta.url), 'utf8');
const ok = data => ({ status: 'ok', data });
const ligne = (jour, modele, appels, cout, autres = {}) => ({
  jour, modele, appels, cout, jetons: appels * 100, lectureCache: appels * 90, sansTarif: false, ...autres,
});
const LIGNES = [
  ligne('2026-10-05', 'Opus 5.5', 10, 100), ligne('2026-10-06', 'Opus 5.5', 5, 25),
  ligne('2026-10-07', 'Haiku 5.5', 2, 1), ligne('2026-12-01', 'Nouveau 1', 3, 0, { sansTarif: true }),
];
const tablesDe = (lignes = LIGNES, { recap, ...autres } = {}) => ({ ...vueClaude({
  details: ok(lignes), modeles: ok([]), jours: ok([]), sessions: ok([]),
  heures: ok(lignes.map(r => ({ ...r, heure: 14 }))),
  reglages: ok([{ timeZone: 'Europe/Paris', genereLe: '2026-12-10T12:00:00Z' }]), ...autres,
}), recap });
const contexte = (langue = 'fr', tables = tablesDe()) => ({
  bilan: calculerBilan(tables, '2026'), ecriture: creerEcriture(langue, 'Europe/Paris'),
});
const poser = elements => { const zone = new Noeud('div'); zone.append(...elements); return zone; };
// Espaces insécables des nombres français : remplacées pour comparer à un texte lisible
const lisible = texte => texte.replace(/[\u00a0\u202f]/g, ' ');
const textesDe = (zone, selecteur) => zone.querySelectorAll(selecteur).map(n => lisible(n.textContent));
const infos = zone => zone.querySelectorAll('[data-info]').map(el => lisible(el.dataset.info));

beforeEach(() => {
  globalThis.document = creerDocument();
  globalThis.requestAnimationFrame = f => f();
});
afterEach(() => { delete globalThis.document; delete globalThis.requestAnimationFrame; });

test('annotations : le trait de la plus basse ne traverse jamais le texte de la plus haute', () => {
  const texte = 'x'.repeat(30), largeur = 900, longueur = 6 + 30 * 6.4;
  for (let a = 0; a <= largeur; a += 25) {
    for (let b = 0; b <= largeur; b += 25) {
      const notes = [{ x: a, texte }, { x: b, texte }], places = placerAnnotations(notes, largeur);
      assert.deepEqual(places.map(p => p.ligne).sort(), [0, 1]);
      places.forEach(({ cote }, i) => {
        const fin = notes[i].x + cote * longueur;
        assert.ok(fin >= 0 && fin <= largeur, `texte coupé : ${a}, ${b}`);
      });
      const haute = places.findIndex(p => p.ligne === 0), basse = 1 - haute;
      const fin = notes[haute].x + places[haute].cote * longueur, { x } = notes[basse];
      assert.ok(!(x > Math.min(notes[haute].x, fin) && x < Math.max(notes[haute].x, fin)), `trait barré : ${a}, ${b}`);
    }
  }
  assert.deepEqual(placerAnnotations([{ x: 890, texte }], largeur), [{ ligne: 0, cote: -1 }]);
});

test('carte : un point par jour, inconnu dit au survol, série et record annotés', () => {
  const zone = poser(dessinerCarte(contexte()));
  const jours = infos(zone);
  assert.equal(jours.length, 365);
  assert.equal(jours[0], '1er janv. : inconnu, hors des relevés');
  assert.ok(jours.includes('5 oct. : 100 $, 10 réponses, surtout Opus 5.5'));
  assert.ok(jours.includes('8 oct. : repos, aucune réponse'));
  assert.ok(jours.includes('1er déc. : inconnu, 3 réponses, surtout Nouveau 1'), 'coût inconnu, pas 0');
  const notes = textesDe(zone, '.rc-note');
  assert.deepEqual(notes, ['Constellation de 3 jours (5 oct. → 7 oct.)', 'Supernova du 5 oct. (100 $)']);
});

test('carte : une puce isole un modèle, la première les rend tous', () => {
  const zone = poser(dessinerCarte(contexte())), puces = zone.querySelectorAll('button');
  const estompes = () => zone.querySelectorAll('.rc-estompe').length;
  assert.deepEqual(puces.map(b => b.textContent), ['Tous les astres', 'Opus 5.5', 'Haiku 5.5', 'Nouveau 1']);
  puces[1].ecouteurs.click();
  assert.equal(estompes(), 2);
  assert.deepEqual(puces.map(b => b.getAttribute('aria-pressed')), ['false', 'true', 'false', 'false']);
  puces[0].ecouteurs.click();
  assert.equal(estompes(), 0);
});

test('spectre : mois inconnu ou sans prix marqué « inconnu », mois observé sans réponse à 0', () => {
  const colonnes = textesDe(poser(dessinerSpectre(contexte())), '.rc-comete');
  assert.equal(colonnes.length, 12);
  assert.deepEqual([colonnes[0], colonnes[10], colonnes[11]], ['inconnujanv.', '0 $nov.', 'inconnudéc.']);
  assert.match(colonnes[9], /^126 \$/);
});

test('spectre : étoile et constellation au même point, parts proportionnelles, total lu sur l’étoile', () => {
  // Trois modèles dont deux minuscules : ils ne doivent pas soulever l'étoile
  const zone = poser(dessinerSpectre(contexte('fr', tablesDe([
    ligne('2026-10-05', 'Opus 5.5', 1, 100), ligne('2026-11-05', 'Opus 5.5', 1, 49),
    ligne('2026-11-05', 'Haiku 5.5', 1, 0.5), ligne('2026-11-05', 'Sonnet 5.5', 1, 0.5),
  ])))), etoiles = zone.querySelectorAll('.rc-etoile');
  const centres = etoiles.map(e => `${e.getAttribute('cx')},${e.getAttribute('cy')}`);
  assert.equal(zone.querySelector('.rc-constellation').getAttribute('points'), centres.join(' '));
  assert.deepEqual(etoiles.map(e => lisible(e.dataset.info).split(' : ')[1]), ['100 $', '50 $']);
  const parts = zone.querySelectorAll('.rc-part');
  assert.deepEqual(parts.map(p => Number(p.getAttribute('height'))), [176, 86.2, 0.9, 0.9]); // 176 pour 100 $
  assert.equal(new Set(parts.map(p => p.getAttribute('width'))).size, 1);
});

test('orbite : une planète par modèle principal, coût écrit, taille valable même sans aucun prix', () => {
  const zone = poser(dessinerOrbite(contexte()));
  assert.deepEqual(infos(zone), ['Opus 5.5 · 125 $', 'Haiku 5.5 · 1 $', 'Nouveau 1 · inconnu']);
  assert.deepEqual(textesDe(zone, 'li'), ['Opus 5.5125 $', 'Haiku 5.51 $', 'Nouveau 1inconnu']);
  const sansPrix = tablesDe([ligne('2026-12-01', 'Nouveau 1', 3, 0, { sansTarif: true })]);
  const [planete] = poser(dessinerOrbite(contexte('fr', sansPrix))).querySelectorAll('.rc-planete');
  assert.equal(planete.getAttribute('r'), '7');
});

test('horloge : 24 rayons, couronne graduée et balayage radar, pic écrit une fois ; absente, elle le dit', () => {
  const zone = poser(dessinerHorloge(contexte()));
  assert.equal(infos(zone).length, 24);
  assert.equal(zone.querySelectorAll('.rc-cran').length, 96);
  assert.ok(zone.querySelector('.rc-balai'));
  assert.equal(zone.querySelector('.rc-repere-pic').textContent, '14 h · 20');
  const sans = poser(dessinerHorloge(contexte('fr', tablesDe(LIGNES, { heures: undefined }))));
  assert.equal(sans.textContent, TEXTES.fr.horaireInconnu);
});

test('fond céleste : méridiens, étoiles nocturnes et millésime sans infobulle parasite', () => {
  const zone = poser(dessinerFond(contexte()));
  assert.equal(infos(zone).length, 0);
  assert.equal(zone.querySelectorAll('.rc-atlas-arc').length, 3);
  assert.equal(zone.querySelectorAll('.rc-atlas-fin').length, 4);
  assert.match(zone.textContent, /EPOCH 2026\.0/);
});

test('chiffres et records : une valeur absente de l’export s’écrit « inconnu », jamais 0', () => {
  const records = textesDe(poser(dessinerRecords(contexte())), '.rc-valeur');
  assert.deepEqual(records, ['inconnu', '3 jours', '100 $', 'inconnu']); // ni activité ni résumés sans _recap.json
  const tables = tablesDe([ligne('2026-12-01', 'Nouveau 1', 3, 0, { sansTarif: true, lectureCache: null })]);
  const chiffres = poser(dessinerChiffres(contexte('en', tables))).querySelectorAll('.rc-valeur');
  assert.deepEqual(chiffres.map(n => n.textContent), ['3', '1', '300', 'unknown']);
});

test('accords et petites valeurs : une réponse, une session, un jour isolé, moins d’une minute', () => {
  const annees = [{
    annee: '2026', activiteDebut: '2026-12-07T13:00:00.000Z', activiteFin: '2026-12-07T13:00:40.000Z', compactages: 1,
  }];
  const tables = tablesDe([ligne('2026-12-07', 'Opus 5.5', 1, 0)], {
    recap: { annees }, sessions: ok([{ jour: '2026-12-07', jourFin: '2026-12-07' }]),
  });
  const ctx = contexte('fr', tables), records = poser(dessinerRecords(ctx));
  assert.deepEqual(textesDe(records, '.rc-valeur'), ['< 1 min', '1 jour', 'inconnu', '1 résumé']);
  assert.deepEqual(textesDe(records, '.rc-note-carte').slice(1), [
    TEXTES.fr.serieAucune, '', 'Conversations résumées pour continuer, sur 1 session.',
  ]);
  const carte = poser(dessinerCarte(ctx));
  assert.ok(infos(carte).includes('7 déc. : 0 $, 1 réponse, surtout Opus 5.5'));
  const rayons = carte.querySelectorAll('circle').map(c => Number(c.getAttribute('r')));
  assert.ok(rayons.every(r => r > 0), 'étoiles visibles sans record');
});

test('semaine : un jour jamais observé est inconnu, un jour observé sans réponse est à 0', () => {
  const tables = tablesDe([ligne('2026-12-07', 'Opus 5.5', 4, 1)]); // lundi ; relevés jusqu'au jeudi 10
  const nombres = poser(dessinerSemaine(contexte('fr', tables))).querySelectorAll('.rc-nombre');
  assert.deepEqual(nombres.map(n => n.textContent), ['4', '0', '0', '0', 'inconnu', 'inconnu', 'inconnu']);
});

test('export : copie figée, sans commande, infobulles gardées, original intact', () => {
  const zone = poser(dessinerCarte(contexte()));
  zone.querySelectorAll('button')[1].ecouteurs.click();
  const avant = zone.outerHTML, corps = lisible(figer(zone));
  assert.equal(zone.outerHTML, avant);
  assert.doesNotMatch(corps, /<button|data-info|rc-estompe|Tous les astres/);
  assert.match(corps, /<title>5 oct\. : 100 \$, 10 réponses, surtout Opus 5\.5<\/title>/);
  assert.match(corps, /<span class="rc-puce">.*Opus 5\.5<\/span>/);
});

const PROJETS = { projetsModeles: [
  ['secret-a', 'Opus 5.5', 90], ['secret-a', 'Haiku 5.5', 10], ['secret-b', 'Opus 5.5', 25],
].map(([projet, modele, cout]) => ({ annee: '2026', projet, modele, cout, appels: 1, appelsSansTarif: 0 })) };

test('projets : orbites concentriques par dossier, segments par modèle et fiche ; absent, la carte le dit', () => {
  const zone = poser(dessinerProjets(contexte('fr', tablesDe(LIGNES, { recap: PROJETS }))));
  assert.deepEqual(textesDe(zone, '.rc-orbite-etiquette'), ['secret-a', 'secret-b']);
  assert.deepEqual(textesDe(zone, '.rc-fiche-cout'), ['100 $', '25 $']);
  assert.equal(zone.querySelectorAll('.rc-orbite-piste').length, 2);
  assert.equal(zone.querySelectorAll('.rc-arc').length, 3);
  assert.deepEqual(infos(zone), [
    'secret-a : 100 $, 2 réponses', 'secret-a, Opus 5.5 : 90 $', 'secret-a, Haiku 5.5 : 10 $',
    'secret-b : 25 $, 1 réponse', 'secret-b, Opus 5.5 : 25 $',
  ]);
  assert.deepEqual(textesDe(zone, '.rc-puce'), ['Opus 5.5', 'Haiku 5.5']);
  assert.equal(poser(dessinerProjets(contexte())).textContent, TEXTES.fr.projetsInconnus);
});

test('projets : la fiche va du modèle le plus cher au moins cher, sans jamais couper un montant', () => {
  const { bilan, ecriture } = contexte();
  const parts = [42, 1617, 184, 50].map((cout, i) => ({ modele: `Modele-assez-long-${i}`, cout }));
  bilan.projets = [{ projet: 'a', nombre: 1, cout: 1893, appels: 22543, parts }];
  const [detail] = textesDe(poser(dessinerProjets({ bilan, ecriture })), '.rc-fiche-detail');
  assert.equal(detail.replace(/\s/g, ' '), '22 543 réponses · Modele-assez-long-1 1 617 $ · …');
});

test('chiffres : une jauge seulement pour une vraie proportion, aucune si elle est inconnue', () => {
  const { bilan, ecriture } = contexte(), jauges = b => (
    poser(dessinerChiffres({ bilan: b, ecriture })).querySelectorAll('.rc-rail-jauge').length
  );
  assert.equal(jauges({ ...bilan, partRelue: 0.9 }), 2);
  assert.equal(jauges({ ...bilan, partRelue: null }), 1);
});

test('projets : prix inconnu en orbite pointillée, autres projets réunis, nom long entier au survol', () => {
  const { bilan, ecriture } = contexte(), long = 'un-nom-de-dossier-vraiment-tres-long';
  bilan.projets = [
    { projet: long, nombre: 1, cout: null, appels: 3, parts: [] },
    { projet: null, nombre: 7, cout: 5, appels: 9, parts: [{ modele: null, cout: 5 }] },
  ];
  const zone = poser(dessinerProjets({ bilan, ecriture }));
  assert.equal(zone.querySelectorAll('.rc-astre-inconnu').length, 1);
  assert.equal(textesDe(zone, '.rc-fiche-detail')[0], '3 réponses');
  assert.equal(zone.querySelectorAll('.rc-arc').length, 1);
  assert.deepEqual(textesDe(zone, '.rc-fiche-nom'), ['un-nom-de-dossier-vra…', 'Autres projets (7)']);
  assert.deepEqual(textesDe(zone, '.rc-fiche-cout'), ['inconnu', '5 $']);
  assert.equal(infos(zone)[0], `${long} : inconnu, 3 réponses`);
  assert.doesNotMatch(zone.outerHTML, /NaN/);
});

test('projets : légende dans l’ordre de la carte, « autres modèles » à la fin', () => {
  const { bilan, ecriture } = contexte(), part = modele => ({ modele, cout: 1 });
  bilan.projets = [
    { projet: 'a', nombre: 1, cout: 2, appels: 1, parts: [part('Haiku 5.5'), part(null)] },
    { projet: 'b', nombre: 1, cout: 1, appels: 1, parts: [part('Opus 5.5')] },
  ];
  assert.deepEqual(textesDe(poser(dessinerProjets({ bilan, ecriture })), '.rc-puce'), [
    'Opus 5.5', 'Haiku 5.5', TEXTES.fr.autres,
  ]);
});

test('export : infobulle d’un élément HTML en attribut title, un <title> n’y serait pas lu', () => {
  const el = new Noeud('span');
  el.setAttribute('data-info', 'détail');
  const zone = poser([el]);
  // Le DOM minimal dit tout en SVG : cette copie-ci est en HTML
  zone.cloneNode = () => {
    const copie = Noeud.prototype.cloneNode.call(zone);
    Object.defineProperty(copie.enfants[0], 'namespaceURI', { value: 'http://www.w3.org/1999/xhtml' });
    return copie;
  };
  assert.match(figer(zone), /<span title="détail"><\/span>/);
});

test('export : le dessin de remplacement est figé, aucun nom de dossier n’y reste, la page garde les siens', () => {
  const { bilan, ecriture } = contexte('fr', tablesDe(LIGNES, { recap: PROJETS }));
  const zone = poser(dessinerProjets({ bilan, ecriture })), contenu = poser([zone]);
  zone.setAttribute('data-dessin', 'projets');
  const masquee = creerEcriture('fr', 'Europe/Paris', nom => `Dossier ${nom.endsWith('a') ? 1 : 2}`);
  const corps = lisible(figer(contenu, { projets: dessinerProjets({ bilan, ecriture: masquee }) }));
  assert.doesNotMatch(corps, /secret|data-info/);
  assert.match(corps, /<title>Dossier 1, Opus 5\.5 : 90 \$<\/title>/);
  assert.match(contenu.textContent, /secret-a/);
});

test('export : document autonome, aucun script ni adresse, valeurs échappées', () => {
  const texte = documentAutonome({
    titre: 'A & <b>', css: `${lirePage('recap.css')}</style><script>`, corps: '<p>ici</p>',
    attributs: { lang: 'fr', 'data-theme': 'light', 'data-source': '"x"' },
  });
  assert.ok(texte.startsWith('<!doctype html>\n<html lang="fr" data-theme="light" data-source="&quot;x&quot;">'));
  assert.match(texte, /<title>A &amp; &lt;b><\/title>/);
  assert.equal(texte.match(/<\/style>/g).length, 1, 'le CSS ne peut pas fermer sa balise');
  assert.match(texte, /default-src 'none'/);
  assert.doesNotMatch(lirePage('recap.css'), /url\(|@import/, 'feuille recopiée : aucune adresse');
});

test('page : chaque data-texte et data-aria a son texte, aucun texte écrit dans recap.html', () => {
  const html = lirePage('recap.html');
  const cles = [...html.matchAll(/data-(?:texte|aria)="(\w+)"/g)].map(m => m[1]);
  assert.ok(cles.length > 15);
  for (const cle of cles) assert.equal(typeof TEXTES.fr[cle], 'string', cle);
  const corps = html.slice(html.indexOf('<body>')).replace(/<!--[\s\S]*?-->|<[^>]+>/g, '');
  assert.equal(corps.trim(), '');
});

test('lien du tableau de bord : année et outil affichés, langue suivie, caché sans aucune réponse', () => {
  const dessiner = (langue, jour, tables = tablesDe()) => {
    const el = new Noeud('a');
    const ctx = { langue, source: 'claude', fuseau: () => 'Europe/Paris', table: nom => tables[nom] };
    dessinerEntreeRecap(el, ctx, new Date(`${jour}T12:00:00Z`));
    return el;
  };
  const el = dessiner('fr', '2026-12-28');
  assert.deepEqual([el.hidden, el.textContent], [false, '✦Rétrospective 2026→']);
  assert.equal(el.href, 'recap.html?year=2026&source=claude');
  assert.equal(dessiner('en', '2027-01-15').textContent, '✦2026 in review→');
  assert.equal(dessiner('fr', '2026-12-28', tablesDe([])).hidden, true);
});
